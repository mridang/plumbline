/**
 * @packageDocumentation
 *
 * The composition root: every service of the app, built once over one
 * {@link Database} and one set of settings, in dependency order. Code that runs
 * for a request asks {@link services} for it and reads the service it needs
 * (`services().domains`, `services().issues.state`); a test builds a
 * `Services` over its own database. Nothing else constructs a service, so how
 * they are wired lives here.
 */

import {
  CloudflareQueue,
  DurableObjectChannel,
  appOrigins,
  runtime,
} from '@/lib/cloudflare';
import { identifiedFetch } from '@/domain/modules/http';
import { systemClock } from '@/utils/clock';
import {
  Aes128GcmEncryptor,
  Es256VapidSigner,
  FetchPushTransport,
  Hkdf,
  SubscriptionIds,
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
  WebPush,
  WebPushSender,
} from '@/lib/push';
import { rateStore } from '@/domain/shell/limits';
import { settingsOf } from '@/domain/shell/settings';
import { IdentityService } from '@/domain/modules/identity';
import { BadgeService } from '@/domain/modules/badges';
import {
  CHECKS,
  RULE_SET_DEFS,
  checksInGroup,
  enabledChecks,
  expandSelection,
  findCheck,
  isCheckId,
  isGroup,
} from '@/domain/modules/checks';
import { ConfigService } from '@/domain/modules/config';
import { QueueService } from '@/domain/modules/queue';
import { DomainsService } from '@/domain/modules/domains';
import { GithubService, readGitHubConfig } from '@/domain/modules/github';
import { Broadcaster, LiveService } from '@/domain/modules/live';
import { RepositoriesService } from '@/domain/modules/repositories';
import { McpService } from '@/domain/mcp';
import { PushService } from '@/domain/modules/push';
import { PreviewBaseline, ReportsService } from '@/domain/modules/reports';
import { IssuesService } from '@/domain/modules/issues';
import {
  ScansService,
  secondsUntilNextRun,
  waitMessage,
} from '@/domain/modules/scans';
import { SuiteService } from '@/domain/suite';
import {
  EraseAccountData,
  FindDisabledRepos,
  FindDueSites,
  FindVisibleRepo,
  SiteOverview,
} from '@/domain/workflows';
import { SITE_NAME, SITE_URL } from '@/domain/shell/site';
import { getDatabase } from '@/domain/db';
import type { AppSettings } from '@/domain/shell/settings';
import type { Catalogue } from '@/domain/modules/config';
import type { PushSubscriptionStore } from '@/lib/push';
import type { HubNamespace, HubNotifier } from '@/domain/modules/live';
import type { IdentityDependencies } from '@/domain/modules/identity';
import type { Database } from '@/domain/db';

/** What the services reach outside the Worker through, which a test replaces with a real function of its own. */
export interface ServiceSeams {
  /** The `fetch` the outbound clients use; the global one when absent. */
  readonly fetcher?: typeof fetch;
  /** Where a page render's request headers come from; Next's `headers()` when absent. */
  readonly requestHeaders?: () => Promise<Headers>;
}

/** The Worker's settings that the services are built from; a test hands in only what it needs. */
export type ServiceEnv = Readonly<Partial<CloudflareEnv>> & ServiceSeams;

/**
 * The sign-in settings, from the Worker's settings.
 *
 * @param env - the Worker's settings
 * @returns what Better Auth is configured with
 */
function authSettings(settings: AppSettings): IdentityDependencies['config'] {
  return {
    secret: settings.SESSION_SECRET ?? '',
    site: { name: SITE_NAME, url: SITE_URL },
    google: {
      clientId: settings.GOOGLE_OAUTH_CLIENT_ID ?? '',
      clientSecret: settings.GOOGLE_OAUTH_CLIENT_SECRET ?? '',
    },
    ...(settings.GITHUB_CLIENT_ID && settings.GITHUB_CLIENT_SECRET
      ? {
          github: {
            clientId: settings.GITHUB_CLIENT_ID,
            clientSecret: settings.GITHUB_CLIENT_SECRET,
          },
        }
      : {}),
  };
}

/**
 * Wakes a person's hub when the Worker has the hub namespace; null otherwise.
 *
 * @param env - the Worker's settings
 * @returns the notifier, or null
 */
function hubNotifierOf(env: ServiceEnv): HubNotifier | null {
  const hubs = hubsOf(env);
  return hubs
    ? new Broadcaster(
        new DurableObjectChannel(
          hubs,
          (userId: string) => userId,
          async (hub, userId) => {
            await hub.notify(userId);
          },
        ),
      )
    : null;
}

/**
 * The Durable Object hubs of the live feed, when the Worker has them.
 *
 * @param env - the Worker's settings
 * @returns the hubs' namespace, or null
 */
function hubsOf(env: ServiceEnv): HubNamespace | null {
  if (!env.USER_HUB) {
    return null;
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the Durable Object binding is typed for no methods; the hub's own namespace type is the contract this app wrote
  return env.USER_HUB as unknown as HubNamespace;
}

/** The catalogue of checks, as the config module reads it (`plumbline.yaml` names its checks and rule sets). */
export const configCatalogue: Catalogue = {
  checks: CHECKS,
  ruleSets: RULE_SET_DEFS,
  findCheck: (id) => findCheck(id),
  isCheckId: (id) => isCheckId(id),
  isGroup: (name) => isGroup(name),
  checksInGroup: (group) => checksInGroup(group),
};

/** Every service of the app, over one database and one set of settings. */
export class Services {
  readonly scans: ScansService;
  readonly domains: DomainsService;
  readonly reports: ReportsService;
  readonly github: GithubService;
  readonly repositories: RepositoriesService;
  readonly config: ConfigService;
  readonly queue: QueueService;
  readonly issues: IssuesService;
  readonly suite: SuiteService;
  readonly identity: IdentityService;
  readonly badges: BadgeService;
  readonly live: LiveService;
  readonly push: PushService;
  readonly eraseAccountData: EraseAccountData;
  readonly findDueSites: FindDueSites;
  readonly findVisibleRepo: FindVisibleRepo;
  readonly findDisabledRepos: FindDisabledRepos;
  readonly mcp: McpService;
  readonly siteOverview: SiteOverview;

  /**
   * Build every service, those others are handed first.
   *
   * @param db - the database
   * @param env - the Worker's settings
   */
  constructor(db: Database, env: ServiceEnv) {
    // The settings are checked once here; a bad value fails the graph's build.
    const settings = settingsOf(env);
    const background = (work: Promise<unknown>): void => {
      runtime.runInBackground(work);
    };
    // The scan queue, when the Worker has one: built here, the one place that connects a binding.
    const scanQueue = env.SCAN_QUEUE
      ? new CloudflareQueue(env.SCAN_QUEUE)
      : undefined;
    const outbound: typeof fetch = identifiedFetch(
      env.fetcher ?? (async (input, init) => fetch(input, init)),
    );
    const webPush = (
      subject: string,
      store: PushSubscriptionStore,
    ): WebPush | null =>
      settings.VAPID_PUBLIC_KEY && settings.VAPID_PRIVATE_KEY
        ? new WebPush({
            sender: new WebPushSender({
              signer: new Es256VapidSigner(
                {
                  publicKey: settings.VAPID_PUBLIC_KEY,
                  privateKey: settings.VAPID_PRIVATE_KEY,
                  subject,
                },
                systemClock,
              ),
              encryptor: new Aes128GcmEncryptor(
                new WebCryptoRandomSource(),
                new WebCryptoKeyPairSource(),
                new Hkdf(),
              ),
              transport: new FetchPushTransport(async (input, init) =>
                fetch(input, init),
              ),
            }),
            store,
            clock: systemClock,
          })
        : null;
    this.scans = new ScansService({
      store: rateStore(db),
      secret: settings.SCAN_SECRET,
      probe: env.PROBE,
      clock: systemClock,
      random: Math.random,
      background,
    });
    this.domains = new DomainsService(
      { read: (input) => this.scans.read(input) },
      { enabledChecks, expandSelection },
      db,
    );
    this.reports = new ReportsService(
      {
        checks: {
          has: (id) => isCheckId(id),
          nameOf: (id) => findCheck(id)?.name,
        },
        limit: { secondsUntilNextRun, waitMessage },
        domains: {
          unknownFields: (body, known) =>
            this.domains.unknownFields(body, known),
          domainPath: (id) => this.domains.domainPath(id),
        },
      },
      db,
    );
    this.findDueSites = new FindDueSites(db);
    this.identity = new IdentityService({
      githubLinks: {
        hasLink: async (userId) =>
          (await this.github.links.getLink(userId)) !== undefined,
      },
      onGitHubSignIn: async (appUserId, accessToken) =>
        this.repositories.access.replaceAccess(
          appUserId,
          await this.github.reachableRepositories(accessToken),
        ),
      db,
      config: authSettings(settings),
      origins: appOrigins,
      fetcher: outbound,
    });
    this.repositories = new RepositoriesService(
      db,
      {
        installationOfRepo: async (repo) =>
          this.github.links.installationOfRepo(repo),
        ownerOfInstallation: async (id) =>
          this.github.links.ownerOfInstallation(id),
      },
      {
        stopChecking: async (repo) =>
          this.domains.repository.stopChecking(repo),
      },
    );
    this.github = new GithubService({
      db,
      disabled: this.repositories.disabled,
      domains: this.domains,
      config: readGitHubConfig(settings),
      fetcher: outbound,
      suite: () => ({
        classifyDeployment: (delivery) =>
          this.suite.classifyDeployment(delivery),
        handleIssueEvent: async (...args) =>
          this.suite.handleIssueEvent(...args),
        loadConfig: async (...args) => this.suite.loadConfig(...args),
        enqueueScan: async (sender, job) =>
          this.queue.scans.enqueueScan(sender, job),
      }),
      queue: () => scanQueue,
      origins: appOrigins,
      background,
    });
    this.config = new ConfigService({
      hosts: { parseHost: (raw) => this.domains.parseHost(raw) },
      registries: {
        isRegistryHost: (host) => this.github.isRegistryHost(host),
      },
      catalogue: configCatalogue,
    });
    this.queue = new QueueService({
      db,
      dueSites: this.findDueSites,
      installations: {
        isConfigured: () => this.github.config !== null,
        staleInstallation: async (before) =>
          this.github.links.staleInstallation(before),
        touchInstallation: async (installationId, at) =>
          this.github.links.touchInstallation(installationId, at),
        syncAsApp: async (userId, installationId) => {
          await this.github.syncAsApp(userId, installationId);
        },
      },
      scanner: {
        keyOf: (job) => this.suite.keyOf(job),
        runJobThrough: async (namespace, name, job) =>
          this.suite.runJobThrough(namespace, name, job),
      },
      sender: scanQueue,
    });
    const baseline = new PreviewBaseline(this.config.globs);
    this.issues = new IssuesService(db, {
      checks: { find: (id) => findCheck(id), has: (id) => isCheckId(id) },
      comparisons: baseline,
      disabled: {
        isRepoDisabled: async (repo) =>
          this.repositories.disabled.isRepoDisabled(repo),
        disableRepo: async (userId, repo, at) =>
          this.repositories.disabled.disableRepo(userId, repo, at),
        stopChecking: async (repo) =>
          this.repositories.disabled.stopChecking(repo),
      },
      github: {
        installationOfRepo: async (repo) =>
          this.github.links.installationOfRepo(repo),
        isConfigured: () => this.github.config !== null,
        installationClient: async (installationId) =>
          this.github.installationClient(installationId),
      },
      background,
    });
    this.suite = new SuiteService({
      domains: this.domains,
      reports: this.reports,
      github: this.github,
      repositories: this.repositories,
      config: this.config,
      issues: this.issues,
      baseline,
      limits: this.queue.limits,
    });
    this.push = new PushService(
      db,
      new SubscriptionIds(),
      this.domains,
      (store) => webPush(settings.VAPID_SUBJECT ?? '', store),
      systemClock,
      settings.VAPID_PUBLIC_KEY,
    );
    this.live = new LiveService(
      db,
      this.domains.repository,
      this.push.repository,
      this.repositories.access,
      hubNotifierOf(env),
      settings.VAPID_SUBJECT
        ? webPush(settings.VAPID_SUBJECT, this.push.repository)
        : null,
    );
    this.badges = new BadgeService(
      {
        sitesOfRepo: (repo, now) =>
          this.domains.repository.standingsOfRepo(repo, now),
      },
      settings.SESSION_SECRET ?? '',
    );
    this.siteOverview = new SiteOverview(db);
    this.eraseAccountData = new EraseAccountData(db);
    this.findVisibleRepo = new FindVisibleRepo(db);
    this.findDisabledRepos = new FindDisabledRepos(db);
    this.mcp = new McpService({
      db,
      auth: this.identity,
      domains: this.domains,
      reports: this.reports,
      graph: () => this,
    });
  }
}

/** One graph per database instance and settings object, dropped with the database. */
const graphs = new WeakMap<
  Database,
  { readonly env: ServiceEnv; readonly services: Services }
>();

/** The settings where there is no request, one object so that a graph built from it is found again. */
const NO_ENV: ServiceEnv = {};

/** The Worker's settings of this request, or none where there is no request (a test of one service). */
function ambientEnv(): ServiceEnv {
  try {
    return runtime.env();
  } catch {
    return NO_ENV;
  }
}

/**
 * The seams of this request's Worker settings, or none where there is no
 * request (a static render). It does not touch the database, so a page can ask
 * for its request headers before anything that needs the request.
 *
 * @returns the seams
 */
export function ambientSeams(): ServiceSeams {
  return ambientEnv();
}

/**
 * The services of this request (over its D1 binding and its settings), or over
 * `db` and `env` when they are given (the queue and the Durable Objects, which
 * have their own).
 */
export function services(
  db: Database = getDatabase(),
  env: ServiceEnv = ambientEnv(),
): Services {
  const known = graphs.get(db);
  if (known?.env === env) {
    return known.services;
  }
  const built = new Services(db, env);
  graphs.set(db, { env, services: built });
  return built;
}
