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
import { GuardsService } from '@/domain/modules/guards';
import { BadgeService } from '@/domain/modules/badges';
import { CHECKS, RULE_SET_DEFS, CheckCatalogue } from '@/domain/modules/checks';
import {
  CONFIG_FILES,
  ConfigModel,
  DEFAULT_RULE_SET,
  ENVIRONMENTS,
  OverlayModel,
  SuiteConfig,
} from '@/domain/modules/config';
import { SiteAddressParser } from '@/domain/modules/addresses';
import { GlobMatcher } from '@/domain/modules/globs';
import { RuleEngine } from '@/domain/modules/levels';
import { ConfigSchema } from '@/domain/modules/jsonschema';
import {
  DeploymentRulesReader,
  RepoConfigLoader,
} from '@/domain/modules/loader';
import { QueueService } from '@/domain/modules/queue';
import { PlanLimits } from '@/domain/modules/limits';
import { TriggerService } from '@/domain/modules/trigger';
import { DomainsService, MAX_DOMAINS } from '@/domain/modules/domains';
import { GithubService } from '@/domain/modules/github';
import { GithubApiClient, GitHubSettings } from '@/domain/modules/client';
import {
  DeploymentClassifier,
  DeploymentDetector,
} from '@/domain/modules/detector';
import { GithubSyncService } from '@/domain/modules/syncing';
import { GithubDeliveryService } from '@/domain/modules/webhooks';
import { LiveService } from '@/domain/modules/live';
import { Broadcaster } from '@/domain/modules/streams';
import { AccessService } from '@/domain/modules/access';
import { SitesService } from '@/domain/modules/sites';
import { RepositoriesService } from '@/domain/modules/repositories';
import { McpService } from '@/domain/mcp';
import { PushService } from '@/domain/modules/push';
import { ReportsService } from '@/domain/modules/reports';
import { ReportIntake } from '@/domain/modules/intake';
import {
  PreviewReportRepository,
  PreviewsService,
} from '@/domain/modules/previews';
import { FindingDiffer, PreviewBaseline } from '@/domain/modules/findings';
import { CheckResults, SuiteRunBuilder } from '@/domain/modules/outcomes';
import { IssuesService } from '@/domain/modules/issues';
import { CheckRunText, ReportText } from '@/domain/modules/wording';
import { IssueText } from '@/domain/modules/narrative';
import {
  IssueOrigin,
  IssueSignature,
  SuitePublisher,
} from '@/domain/modules/publishing';
import { CheckRunPublisher } from '@/domain/modules/checkruns';
import { GitHubCalls, IssueCloser } from '@/domain/modules/closing';
import { IssueReopener } from '@/domain/modules/reopening';
import { CheckSyncer } from '@/domain/modules/tracking';
import { FollowingService } from '@/domain/modules/following';
import { RunDispatcher } from '@/domain/modules/dispatching';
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
import type { HubNotifier } from '@/domain/modules/live';
import type { HubNamespace } from '@/domain/modules/streams';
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

/** The JSON Schema of `plumbline.yaml`, built from the reader's own definitions and the catalogue. */
export const configSchema = new ConfigSchema({
  files: CONFIG_FILES,
  environments: ENVIRONMENTS,
  keys: ConfigModel.schema.shape,
  overlayKeys: OverlayModel.schema.shape,
  defaultRuleSet: DEFAULT_RULE_SET,
});

/**
 * The intake of posted reports, over the catalogue of checks.
 *
 * @param domains - checks a body for fields nobody asked for
 * @returns the intake
 */
function intakeOf(domains: DomainsService): ReportIntake {
  return new ReportIntake(
    {
      has: (id) => checkCatalogue.isCheckId(id),
      nameOf: (id) => checkCatalogue.findCheck(id)?.name,
    },
    { unknownFields: (body, known) => domains.unknownFields(body, known) },
  );
}

/**
 * The services that read `plumbline.yaml` and judge a site by it, built over
 * the domains and the GitHub module they need.
 *
 * @param domains - parses host names
 * @param detector - knows which hosts are package registries
 * @returns the address parser, glob matcher, rule engine, reader, loader and rules reader
 */
function configParts(domains: DomainsService, detector: DeploymentDetector) {
  const addresses = new SiteAddressParser(
    { parseHost: (raw) => domains.parseHost(raw) },
    { isRegistryHost: (host) => detector.isRegistryHost(host) },
  );
  const config = new SuiteConfig(addresses, configCatalogue);
  const loader = new RepoConfigLoader(config);
  return {
    addresses,
    globs: new GlobMatcher(),
    levels: new RuleEngine(configCatalogue),
    config,
    loader,
    deploymentRules: new DeploymentRulesReader(config, loader),
  };
}

/** Every service of the app, over one database and one set of settings. */
export class Services {
  readonly scans: ScansService;
  readonly targets: TargetsService;
  readonly tokens: TokensService;
  readonly cooldown: CooldownService;
  readonly domains: DomainsService;
  readonly intake: ReportIntake;
  readonly reports: ReportsService;
  readonly previews: PreviewsService;
  readonly github: GithubService;
  readonly client: GithubApiClient;
  readonly detector: DeploymentDetector;
  readonly classifier: DeploymentClassifier;
  readonly syncing: GithubSyncService;
  readonly webhooks: GithubDeliveryService;
  readonly access: AccessService;
  readonly sites: SitesService;
  readonly repositories: RepositoriesService;
  readonly addresses: SiteAddressParser;
  readonly globs: GlobMatcher;
  readonly levels: RuleEngine;
  readonly config: SuiteConfig;
  readonly loader: RepoConfigLoader;
  readonly deploymentRules: DeploymentRulesReader;
  readonly queue: QueueService;
  readonly limits: PlanLimits;
  readonly trigger: TriggerService;
  readonly issues: IssuesService;
  readonly wording: CheckRunText;
  readonly narrative: IssueText;
  readonly reportText: ReportText;
  readonly publishing: SuitePublisher;
  readonly following: FollowingService;
  readonly dispatching: RunDispatcher;
  readonly identity: IdentityService;
  readonly guards: GuardsService;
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
    const settings = settingsOf(env);
    const background = (work: Promise<unknown>): void => {
      runtime.runInBackground(work);
    };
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
    this.intake = intakeOf(this.domains);
    this.reports = new ReportsService(
      {
        intake: this.intake,
        limit: manualRunLimit,
        domains: { domainPath: (id) => this.domains.domainPath(id) },
      },
      db,
    );
    this.previews = new PreviewsService(new PreviewReportRepository(db));
    this.findDueSites = new FindDueSites(db);
    const identity = identityParts(this, db, settings, outbound);
    this.identity = identity.identity;
    this.guards = identity.guards;
    this.access = new AccessService(db);
    this.sites = new SitesService(siteStoreOf(this.domains));
    this.repositories = new RepositoriesService(db, ...repositoriesPorts(this));
    this.client = new GithubApiClient(
      gitHubSettings.readGitHubConfig(settings),
      outbound,
    );
    this.github = new GithubService({ db, api: this.client });
    this.detector = new DeploymentDetector({
      parseHost: (raw) => this.domains.parseHost(raw),
    });
    this.classifier = new DeploymentClassifier({
      parse: (value) => this.addresses.parse(value),
    });
    this.syncing = new GithubSyncService(this.detector, {
      loadConfig: async (...args) => this.loader.loadConfig(...args),
    });
    this.webhooks = new GithubDeliveryService({
      db,
      classifier: this.classifier,
      github: this.github.links,
      deployments: this.detector,
      githubApi: this.client,
      disabled: this.repositories.disabled,
      origins: appOrigins,
      runInBackground: background,
      ...githubWorkflowPorts(this, scanQueue),
    });
    const parts = configParts(this.domains, this.detector);
    this.addresses = parts.addresses;
    this.globs = parts.globs;
    this.levels = parts.levels;
    this.config = parts.config;
    this.loader = parts.loader;
    this.deploymentRules = parts.deploymentRules;
    this.limits = new PlanLimits();
    this.queue = new QueueService(db, {
      keyOf: (job) => scanner.keyOf(job),
      runJobThrough: async (namespace, name, job) =>
        scanner.runJobThrough(namespace, name, job),
    });
    this.trigger = new TriggerService(
      this.findDueSites,
      triggerInstallations(this),
      this.queue,
      this.limits,
      scanQueue,
    );
    const baseline = new PreviewBaseline(this.globs);
    const issueGroup = issuePartsOf(this, db, baseline);
    this.issues = issueGroup.issues;
    this.wording = issueGroup.wording;
    this.narrative = issueGroup.narrative;
    this.reportText = issueGroup.text;
    this.publishing = issueGroup.publishing;
    this.dispatching = issueGroup.dispatching;
    this.following = issueGroup.following;
    const differ = new FindingDiffer();
    const runBuilder = new SuiteRunBuilder(this.intake, new CheckResults());
    this.checkSites = new CheckSites(
      this.reports.history,
      this.domains.repository,
      runBuilder,
      this.config,
      this.levels,
      differ,
      this.reportText,
      this.limits,
    );
    const publisher = this.publishing;
    const dispatcher = this.dispatching;
    this.handleDeployment = new HandleDeployment({
      deployGaps: this.repositories.deployGaps,
      disabled: this.repositories.disabled,
      github: this.github,
      reconciler: this.sites,
      rulesReader: this.deploymentRules,
      publisher,
      globs: this.globs,
      addresses: this.addresses,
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
      limits: this.limits,
      checkSites: this.checkSites,
      handleDeployment: this.handleDeployment,
    });
    this.collectScanRun = new CollectScanRun({ scanner, runBuilder });
    this.syncRepositoryDeployments = new SyncRepositoryDeployments({
      github: this.github,
      syncing: this.syncing,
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
      following: this.following,
    });
    this.pauseRepository = new PauseRepository({
      disabled: this.repositories.disabled,
      following: this.following,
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
 * What the trigger asks of the GitHub module and the installation sync.
 *
 * @param graph - the services, whose members are read when a call is made
 * @returns the trigger's installations port
 */
function triggerInstallations(
  graph: Services,
): ConstructorParameters<typeof TriggerService>[1] {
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
 * Builds the sign-in service and the guards that read its sessions.
 *
 * @param graph - the graph being built, read for the GitHub link and account workflows
 * @param db - the database
 * @param settings - the checked settings
 * @param outbound - the fetch the services call out with
 * @returns the identity service and the guards
 */
function identityParts(
  graph: Services,
  db: Database,
  settings: ReturnType<typeof settingsOf>,
  outbound: typeof fetch,
) {
  const identity = new IdentityService({
    githubLinks: {
      hasLink: async (userId) =>
        (await graph.github.links.getLink(userId)) !== undefined,
    },
    onGitHubSignIn: async (appUserId, accessToken) =>
      graph.linkGithubAccount.run(appUserId, accessToken),
    db,
    config: authSettings(settings),
    origins: appOrigins,
    fetcher: outbound,
  });
  const guards = new GuardsService({
    sessions: {
      session: async (headers, live) => identity.session(headers, live),
    },
    users: identity.users,
    origins: appOrigins,
  });
  return { identity, guards };
}

/**
 * Builds the issue modules in the order they depend on each other.
 *
 * @param graph - the graph being built, read for GitHub access
 * @param db - the database
 * @param baseline - compares a preview with its live site
 * @returns the store, the words, the publisher, the dispatcher and the follow-up
 */
function issuePartsOf(
  graph: Services,
  db: Database,
  baseline: PreviewBaseline,
) {
  const checkLookup = {
    lookup: (id: string) => checkCatalogue.findCheck(id),
    has: (id: string) => checkCatalogue.isCheckId(id),
  };
  const issues = new IssuesService(db);
  const text = new ReportText();
  const wording = new CheckRunText(baseline, checkLookup, text);
  const narrative = new IssueText(checkLookup, text);
  const errors = new GitHubCalls();
  const origins = new IssueOrigin();
  const fingerprint = new IssueSignature();
  const closer = new IssueCloser(issues.state, narrative, errors, origins);
  const syncer = new CheckSyncer(issues.state, narrative, errors, fingerprint);
  const publishing = new SuitePublisher(
    issues.state,
    {
      reportedFindings: (findings, level) =>
        text.reportedFindings(findings, level),
      deferredComment: (deferred) => narrative.deferredComment(deferred),
    },
    checkLookup,
    closer,
    syncer,
    errors,
    origins,
    fingerprint,
  );
  const reopener = new IssueReopener(issues.state, narrative, errors);
  const dispatching = new RunDispatcher(text);
  const following = new FollowingService(
    issues.state,
    {
      reopenIssue: async (api, input) => reopener.reopenIssue(api, input),
      closeUndeployed: async (api, input) =>
        publishing.closeUndeployed(api, input),
      pauseBetweenWrites: async () => publishing.pauseBetweenWrites(),
    },
    issuesGithub(graph),
  );
  return {
    issues,
    wording,
    narrative,
    text,
    publishing,
    dispatching,
    following,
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
): ConstructorParameters<typeof FollowingService>[2] {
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
  return new CheckPreview({
    runs: graph.reports.history,
    domains: graph.domains.repository,
    previewReports: graph.previews,
    domainsService: graph.domains,
    checkRuns: new CheckRunPublisher(graph.wording),
    dispatcher: graph.dispatching,
    rules: graph.levels,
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
  scanQueue: Parameters<QueueService['enqueueScan']>[0],
): Pick<
  ConstructorParameters<typeof GithubDeliveryService>[0],
  'jobs' | 'issueEvents' | 'rereads'
> {
  return {
    jobs: {
      enqueue: async (job) =>
        graph.queue.enqueueScan(scanQueue, {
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
