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
import { OutboundFetch } from '@/domain/modules/http';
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
import { CHECKS, RULE_SET_DEFS, CheckCatalogue } from '@/domain/modules/checks';
import { ConfigService } from '@/domain/modules/config';
import { QueueService } from '@/domain/modules/queue';
import { DomainsService, MAX_DOMAINS } from '@/domain/modules/domains';
import { GithubService, GitHubSettings } from '@/domain/modules/github';
import { Broadcaster, LiveService } from '@/domain/modules/live';
import { AccessService } from '@/domain/modules/access';
import { SitesService } from '@/domain/modules/sites';
import { RepositoriesService } from '@/domain/modules/repositories';
import { McpService } from '@/domain/mcp';
import { PushService } from '@/domain/modules/push';
import {
  CheckResults,
  FindingDiffer,
  PreviewBaseline,
  ReportsService,
  SuiteRunBuilder,
} from '@/domain/modules/reports';
import { IssuesService } from '@/domain/modules/issues';
import { ScannerService, ScansService } from '@/domain/modules/scans';
import { CooldownService, ManualRunLimit } from '@/domain/modules/cooldown';
import { TargetsService } from '@/domain/modules/targets';
import { TokensService } from '@/domain/modules/tokens';
import {
  ApplyIssueEvent,
  CheckPreview,
  CheckSites,
  CollectScanRun,
  EraseAccountData,
  FindDisabledRepos,
  FindDueSites,
  FindVisibleRepo,
  HandleDeployment,
  LinkGithubAccount,
  PauseRepository,
  PublishCheckIssues,
  RunQueuedScan,
  SiteOverview,
  SyncAccountRepositories,
  SyncInstallation,
  SyncRepositoryDeployments,
} from '@/domain/workflows';
import { SITE_NAME, SITE_URL } from '@/domain/shell/site';
import { getDatabase } from '@/domain/db';
import type { AppSettings } from '@/domain/shell/settings';
import type { Catalogue } from '@/domain/modules/config';
import type { PushSubscriptionStore } from '@/lib/push';
import type { HubNamespace, HubNotifier } from '@/domain/modules/live';
import type { IdentityDependencies } from '@/domain/modules/identity';
import type { Database } from '@/domain/db';
import type { SiteStore } from '@/domain/modules/sites';

const outboundFetch = new OutboundFetch();
const checkCatalogue = new CheckCatalogue();
const gitHubSettings = new GitHubSettings();
const manualRunLimit = new ManualRunLimit();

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
  findCheck: (id) => checkCatalogue.findCheck(id),
  isCheckId: (id) => checkCatalogue.isCheckId(id),
  isGroup: (name) => checkCatalogue.isGroup(name),
  checksInGroup: (group) => checkCatalogue.checksInGroup(group),
};

/** Every service of the app, over one database and one set of settings. */
export class Services {
  readonly scans: ScansService;
  readonly targets: TargetsService;
  readonly tokens: TokensService;
  readonly cooldown: CooldownService;
  readonly domains: DomainsService;
  readonly reports: ReportsService;
  readonly github: GithubService;
  readonly access: AccessService;
  readonly sites: SitesService;
  readonly repositories: RepositoriesService;
  readonly config: ConfigService;
  readonly queue: QueueService;
  readonly issues: IssuesService;
  readonly identity: IdentityService;
  readonly badges: BadgeService;
  readonly live: LiveService;
  readonly push: PushService;
  readonly checkSites: CheckSites;
  readonly handleDeployment: HandleDeployment;
  readonly runQueuedScan: RunQueuedScan;
  readonly collectScanRun: CollectScanRun;
  readonly syncRepositoryDeployments: SyncRepositoryDeployments;
  readonly syncInstallation: SyncInstallation;
  readonly syncAccountRepositories: SyncAccountRepositories;
  readonly applyIssueEvent: ApplyIssueEvent;
  readonly pauseRepository: PauseRepository;
  readonly linkGithubAccount: LinkGithubAccount;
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
    const scanner = new ScannerService();
    const outbound: typeof fetch = outboundFetch.identifiedFetch(
      env.fetcher ?? (async (input, init) => fetch(input, init)),
    );
    const webPush = (
      subject: string,
      store: PushSubscriptionStore,
    ): WebPush | null => webPusher(settings, subject, store);
    this.scans = new ScansService(env.PROBE, Math.random);
    this.targets = new TargetsService();
    this.tokens = new TokensService(settings.SCAN_SECRET, systemClock);
    this.cooldown = cooldownOf(db, background);
    this.domains = new DomainsService(
      { read: (input) => this.targets.read(input) },
      checkCatalogue,
      db,
    );
    this.reports = new ReportsService(
      {
        checks: {
          has: (id) => checkCatalogue.isCheckId(id),
          nameOf: (id) => checkCatalogue.findCheck(id)?.name,
        },
        limit: manualRunLimit,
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
        this.linkGithubAccount.run(appUserId, accessToken),
      db,
      config: authSettings(settings),
      origins: appOrigins,
      fetcher: outbound,
    });
    this.access = new AccessService(db);
    this.sites = new SitesService(siteStoreOf(this.domains));
    this.repositories = new RepositoriesService(db, ...repositoriesPorts(this));
    this.github = new GithubService({
      db,
      disabled: this.repositories.disabled,
      hosts: { parseHost: (raw) => this.domains.parseHost(raw) },
      addresses: { parse: (value) => this.config.addresses.parse(value) },
      configs: {
        loadConfig: async (...args) => this.config.loader.loadConfig(...args),
      },
      config: gitHubSettings.readGitHubConfig(settings),
      fetcher: outbound,
      ...githubWorkflowPorts(this, scanQueue),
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
      installations: queueInstallations(this),
      scanner: {
        keyOf: (job) => scanner.keyOf(job),
        runJobThrough: async (namespace, name, job) =>
          scanner.runJobThrough(namespace, name, job),
      },
      sender: scanQueue,
    });
    const baseline = new PreviewBaseline(this.config.globs);
    this.issues = new IssuesService(db, {
      checks: {
        lookup: (id) => checkCatalogue.findCheck(id),
        has: (id) => checkCatalogue.isCheckId(id),
      },
      comparisons: baseline,
      github: issuesGithub(this),
    });
    const differ = new FindingDiffer();
    const runBuilder = new SuiteRunBuilder(this.reports, new CheckResults());
    this.checkSites = new CheckSites(
      this.reports.history,
      this.domains.repository,
      runBuilder,
      this.config.parser,
      this.config.rules,
      differ,
      this.issues.report,
      this.queue.limits,
    );
    const { publisher, dispatcher } = this.issues;
    this.handleDeployment = new HandleDeployment({
      deployGaps: this.repositories.deployGaps,
      disabled: this.repositories.disabled,
      github: this.github,
      reconciler: this.sites,
      rulesReader: this.config.deploymentRules,
      publisher,
      globs: this.config.globs,
      addresses: this.config.addresses,
      checkSites: this.checkSites,
      publishCheckIssues: new PublishCheckIssues({
        domains: this.domains.repository,
        publisher,
        dispatcher,
      }),
      checkPreview: previewChecker(this, baseline, differ),
    });
    this.runQueuedScan = new RunQueuedScan({
      disabled: this.repositories.disabled,
      github: this.github,
      limits: this.queue.limits,
      checkSites: this.checkSites,
      handleDeployment: this.handleDeployment,
    });
    this.collectScanRun = new CollectScanRun({ scanner, runBuilder });
    this.syncRepositoryDeployments = new SyncRepositoryDeployments({
      github: this.github,
      domains: this.domains,
      sites: this.sites,
    });
    this.syncInstallation = new SyncInstallation({
      github: this.github,
      sync: this.syncRepositoryDeployments,
    });
    this.syncAccountRepositories = new SyncAccountRepositories({
      github: this.github,
      installation: this.syncInstallation,
    });
    this.applyIssueEvent = new ApplyIssueEvent({
      disabled: this.repositories.disabled,
      issues: this.issues,
    });
    this.pauseRepository = new PauseRepository({
      disabled: this.repositories.disabled,
      issues: this.issues,
      background,
    });
    this.linkGithubAccount = new LinkGithubAccount({
      github: this.github,
      access: this.access,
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
      this.access,
      hubNotifierOf(env),
      settings.VAPID_SUBJECT
        ? webPush(settings.VAPID_SUBJECT, this.push.repository)
        : null,
    );
    this.badges = new BadgeService(
      {
        sitesOfRepo: async (repo, now) =>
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
 * The Web Push sender, or `null` when the VAPID keys are not set.
 *
 * @param settings - the checked settings
 * @param subject - the VAPID subject
 * @param store - where the subscriptions are kept
 * @returns the sender, or `null`
 */
function webPusher(
  settings: ReturnType<typeof settingsOf>,
  subject: string,
  store: PushSubscriptionStore,
): WebPush | null {
  return settings.VAPID_PUBLIC_KEY && settings.VAPID_PRIVATE_KEY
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
}

/**
 * What the queue asks of the GitHub module and the installation sync.
 *
 * @param graph - the services, whose members are read when a call is made
 * @returns the queue's installations port
 */
function queueInstallations(
  graph: Services,
): ConstructorParameters<typeof QueueService>[0]['installations'] {
  return {
    isConfigured: () => graph.github.config !== null,
    staleInstallation: async (before) =>
      graph.github.links.staleInstallation(before),
    touchInstallation: async (installationId, at) =>
      graph.github.links.touchInstallation(installationId, at),
    syncAsApp: async (userId, installationId) => {
      await graph.syncInstallation.run(userId, installationId);
    },
  };
}

/**
 * What the issues module asks of the GitHub module.
 *
 * @param graph - the services, whose members are read when a call is made
 * @returns the issues module's GitHub port
 */
function issuesGithub(
  graph: Services,
): ConstructorParameters<typeof IssuesService>[1]['github'] {
  return {
    installationOfRepo: async (repo) =>
      graph.github.links.installationOfRepo(repo),
    isConfigured: () => graph.github.config !== null,
    installationClient: async (installationId) =>
      graph.github.installationClient(installationId),
  };
}

/**
 * The workflow that checks a preview deployment.
 *
 * @param graph - the services built so far
 * @param baseline - what a preview is compared with
 * @param differ - how two runs differ
 * @returns the workflow
 */
function previewChecker(
  graph: Services,
  baseline: PreviewBaseline,
  differ: FindingDiffer,
): CheckPreview {
  const { publisher, dispatcher } = graph.issues;
  return new CheckPreview({
    runs: graph.reports.history,
    domains: graph.domains.repository,
    previewReports: graph.reports.previews,
    domainsService: graph.domains,
    publisher,
    dispatcher,
    rules: graph.config.rules,
    baseline,
    differ,
  });
}

/**
 * What the GitHub module asks of the queue and of the workflows.
 *
 * @param graph - the services, whose members are read when a call is made
 * @param scanQueue - the Worker's scan queue, when it has one
 * @returns the three ports
 */
function githubWorkflowPorts(
  graph: Services,
  scanQueue: Parameters<QueueService['scans']['enqueueScan']>[0],
): Pick<
  ConstructorParameters<typeof GithubService>[0],
  'jobs' | 'issueEvents' | 'rereads'
> {
  return {
    jobs: {
      enqueue: async (job) =>
        graph.queue.scans.enqueueScan(scanQueue, {
          kind: 'deployment',
          ...job,
        }),
    },
    issueEvents: {
      handleIssueEvent: async (slug, delivery, makeApi) =>
        graph.applyIssueEvent.run(slug, delivery, makeApi),
    },
    rereads: {
      reread: async (userId, installationId) => {
        await graph.syncInstallation.run(userId, installationId);
      },
    },
  };
}

/**
 * The cooldown between scans, counting in the shared counters of the database.
 *
 * @param db - the database the counters are in
 * @param background - runs work after the response has been sent
 * @returns the cooldown service
 */
function cooldownOf(
  db: Database,
  background: (work: Promise<unknown>) => void,
): CooldownService {
  return new CooldownService(
    rateStore(db),
    systemClock,
    Math.random,
    background,
  );
}

/**
 * What the sites module asks of the domains: the person's stored sites.
 *
 * @param domains - the domains service that owns the table
 * @returns the store the sites module reads and changes sites through
 */
function siteStoreOf(domains: DomainsService): SiteStore {
  const { repository } = domains;
  return {
    maxSites: MAX_DOMAINS,
    countSites: async (userId) => repository.countDomains(userId),
    findSiteByHost: async (userId, host) =>
      repository.findDomainByHost(userId, host),
    listSitesOfRepo: async (userId, repo) =>
      repository.listDomainsOfRepo(userId, repo),
    addSite: async (userId, host, repo, origin) =>
      repository.addDomain(userId, host, repo, origin),
    deleteSites: async (userId, ids) => repository.deleteSites(userId, ids),
  };
}

/**
 * What the repositories module asks of GitHub and of the domains.
 *
 * @param graph - the services, whose members are read when a call is made
 * @returns the two ports, in the order the service takes them
 */
function repositoriesPorts(
  graph: Services,
): [
  ConstructorParameters<typeof RepositoriesService>[1],
  ConstructorParameters<typeof RepositoriesService>[2],
] {
  return [
    {
      installationOfRepo: async (repo) =>
        graph.github.links.installationOfRepo(repo),
      ownerOfInstallation: async (id) =>
        graph.github.links.ownerOfInstallation(id),
    },
    {
      stopChecking: async (repo) => graph.domains.repository.stopChecking(repo),
    },
  ];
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
