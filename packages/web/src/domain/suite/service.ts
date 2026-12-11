/**
 * @packageDocumentation
 *
 * What runs the checks of a repository's sites after a deployment, and on a
 * schedule: reading `plumbline.yaml`, resolving the rules, building the run of a
 * scan, keeping the GitHub issues and check runs, and pausing a repository. The
 * configuration comes from the config module and the queue of scan jobs from
 * the queue module. The rest of the app asks the suite
 * through this class; the classes it is made of are private to the package.
 */

import { sink } from '@/utils/log';
import { CheckResults } from './findings/check-results';
import { DeploymentHandler } from './runs/handler';
import { DeploymentRunner } from './runs/runner';
import { FindingDiffer } from './findings/differ';
import { IssueEventHandler } from './issues/events';
import { PreviewBaseline } from './findings/baseline';
import { RepoPauser } from './issues/pauser';
import { RunDispatcher } from './runs/dispatcher';
import { RunReportWriter } from './runs/report-writer';
import { ScannerService } from './scanning/service';
import { SiteUnreachableError } from './scanning/scanner';
import { SuitePublisher } from './issues/publisher';
import { SuiteRunBuilder } from './runs/run-builder';
import { IssueHistoryRepository } from './repositories/issue-history';
import { SuiteRepository } from './repositories/state';
import type { ConfigService, RepoConfigLoader } from '@/domain/modules/config';
import type {
  PlanLimits,
  ScanJob,
  ScannerNamespace,
} from '@/domain/modules/queue';
import type { SuiteRun } from './runs/run-builder';
import type { Live } from '@/domain/modules/live';
import type { DomainsService } from '@/domain/modules/domains';
import type { GithubService } from '@/domain/modules/github';
import type { RepositoriesService } from '@/domain/modules/repositories';
import type { ReportsService } from '@/domain/modules/reports';
import type { Database } from '@/domain/db';

/** What the suite is built from. */
export interface SuiteDependencies {
  /** The database the suite's runs, issues, previews and queue are kept in. */
  readonly db: Database;
  /** Reads host names. */
  readonly domains: DomainsService;
  /** Checks what a scan found. */
  readonly reports: ReportsService;
  /** Talks to GitHub as the app. */
  readonly github: GithubService;
  /** Which repositories are off and which deployments named no address. */
  readonly repositories: RepositoriesService;
  /** Reads `plumbline.yaml` and applies the rules. */
  readonly config: ConfigService;
  /** What one Worker invocation may do, by plan. */
  readonly limits: PlanLimits;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}

/** The checks of a repository's sites. */
export class SuiteService {
  /** The server's runs, issues and webhook deliveries. */
  public readonly state: SuiteRepository;
  /** What was said of each issue over time. */
  public readonly issueHistory: IssueHistoryRepository;
  readonly #disabled: RepositoriesService['disabled'];
  readonly #github: GithubService;
  readonly #limits: PlanLimits;
  readonly #scanner = new ScannerService();
  readonly #config: ConfigService['parser'];
  readonly #configLoader: RepoConfigLoader;
  readonly #runBuilder: SuiteRunBuilder;
  readonly #runner: DeploymentRunner;
  readonly #handler: DeploymentHandler;
  readonly #issueEvents: IssueEventHandler;
  readonly #pauser: RepoPauser;

  /**
   * Make the suite.
   *
   * @param deps - what the suite is built from
   */
  public constructor(deps: SuiteDependencies) {
    const { db, domains, reports, github, background, repositories, config } =
      deps;
    this.#limits = deps.limits;
    this.issueHistory = new IssueHistoryRepository(db);
    this.state = new SuiteRepository(db, this.issueHistory);
    const repos = {
      suite: this.state,
      previewReports: reports.previews,
      domains: domains.repository,
      github: github.links,
      disabled: repositories.disabled,
      deployGaps: repositories.deployGaps,
    };
    this.#disabled = repos.disabled;
    this.#github = github;
    const { globs, rules, addresses } = config;
    const differ = new FindingDiffer();
    const baseline = new PreviewBaseline(globs);
    const reportWriter = new RunReportWriter(baseline);
    this.#config = config.parser;
    this.#configLoader = config.loader;
    this.#runBuilder = new SuiteRunBuilder(reports, new CheckResults());
    const dispatcher = new RunDispatcher(reportWriter);
    const publisher = new SuitePublisher(repos.suite, reportWriter);
    this.#runner = new DeploymentRunner(
      reports.history,
      repos.domains,
      this.#runBuilder,
      this.#config,
      rules,
      differ,
      reportWriter,
      this.#limits,
      addresses,
    );
    this.#issueEvents = new IssueEventHandler(
      repos.disabled,
      repos.suite,
      publisher,
    );
    this.#pauser = new RepoPauser(
      repos.disabled,
      repos.github,
      github,
      publisher,
      background,
    );
    this.#handler = new DeploymentHandler({
      runs: reports.history,
      domains: repos.domains,
      deployGaps: repos.deployGaps,
      disabled: repos.disabled,
      previewReports: repos.previewReports,
      github,
      domainsService: domains,
      configLoader: this.#configLoader,
      suiteConfig: this.#config,
      runner: this.#runner,
      publisher,
      dispatcher,
      rules,
      baseline,
      globs,
      differ,
      addresses,
    });
  }

  /**
   * Read a repository's `plumbline.yaml` at a ref.
   *
   * @param api - the GitHub client of the installation
   * @param repo - the repository
   * @param ref - the branch or commit
   * @returns the file, or why it could not be read
   */
  public async loadConfig(
    ...args: Parameters<RepoConfigLoader['loadConfig']>
  ): ReturnType<RepoConfigLoader['loadConfig']> {
    return this.#configLoader.loadConfig(...args);
  }

  /**
   * What a delivery of a deployment status is a deployment of.
   *
   * @param delivery - the delivery
   * @returns the deployment, or null when it is not one to check
   */
  public classifyDeployment(
    delivery: Parameters<DeploymentRunner['classifyDeployment']>[0],
  ): ReturnType<DeploymentRunner['classifyDeployment']> {
    return this.#runner.classifyDeployment(delivery);
  }

  /**
   * Check one site and store the run.
   *
   * @param args - the person, the site, what the run can be given in place of the real thing, and the previous run
   * @returns what the run came to
   */
  public async checkSite(
    ...args: Parameters<DeploymentRunner['checkSite']>
  ): ReturnType<DeploymentRunner['checkSite']> {
    return this.#runner.checkSite(...args);
  }

  /**
   * Check each site of a repository and store what was found.
   *
   * @param args - the person, the repository and commit, and what the runs can be given in place of the real thing
   * @returns what each site's run came to
   */
  public async checkDeployment(
    ...args: Parameters<DeploymentRunner['checkDeployment']>
  ): ReturnType<DeploymentRunner['checkDeployment']> {
    return this.#runner.checkDeployment(...args);
  }

  /**
   * Handle a successful deployment of a repository the app is installed on.
   *
   * @param args - the installation, the person, the deployment and what the work can be given in place of the real thing
   */
  public async handleDeployment(
    ...args: Parameters<DeploymentHandler['handleDeployment']>
  ): Promise<void> {
    await this.#handler.handleDeployment(...args);
  }

  /**
   * Follow what a person did to an issue of the app.
   *
   * @param args - the app's slug, the delivery and a function that makes the GitHub client
   */
  public async handleIssueEvent(
    ...args: Parameters<IssueEventHandler['handleIssueEvent']>
  ): Promise<void> {
    await this.#issueEvents.handleIssueEvent(...args);
  }

  /**
   * Turn off the checks of a repository and close its open issues.
   *
   * @param args - the person, the repository and what can be given in place of the real thing
   */
  public async pauseRepo(
    ...args: Parameters<RepoPauser['pauseRepo']>
  ): Promise<void> {
    await this.#pauser.pauseRepo(...args);
  }

  /**
   * The key a scan job is kept under in the queue.
   *
   * @param job - the job
   * @returns the key
   */
  public keyOf(job: Readonly<ScanJob>): string {
    return this.#scanner.keyOf(job);
  }

  /**
   * Run a queued job in the scanner Durable Object called `name`.
   *
   * @param namespace - the scanner's namespace
   * @param name - the object's name
   * @param job - the job
   */
  public async runJobThrough(
    namespace: ScannerNamespace | undefined,
    name: string,
    job: Readonly<ScanJob>,
  ): Promise<void> {
    await this.#scanner.runJobThrough(namespace, name, job);
  }

  /**
   * Read a scanner's stream to its end and build the run it came to.
   *
   * @param body - the scanner's stream
   * @returns the run
   */
  public async collectRun(body: ReadableStream<Uint8Array>): Promise<SuiteRun> {
    return this.#runBuilder.suiteRunOf(await this.#scanner.collectScan(body));
  }

  /**
   * Run one queued job to its end. Throws when the scanner itself failed (the
   * probe was busy or down, the stream broke), so that the queue tries the job
   * again; a site that does not answer is not a failure, it is a result.
   *
   * @param job - the job
   * @param work - where the scans come from and who is told
   * @param work.env - the Worker's settings
   * @param work.live - tells the dashboards what is checking and what was found
   * @param work.scan - scans an address and builds its run
   */
  public async performJob(
    job: Readonly<ScanJob>,
    work: {
      readonly env: Readonly<{ WORKERS_PLAN?: string }>;
      readonly live: Live;
      readonly scan: (url: string) => Promise<SuiteRun>;
    },
  ): Promise<void> {
    // eslint-disable-next-line functional/no-let -- set by the `run` callback while the job runs, read after it
    let trouble: Error | undefined;
    const run = async (url: string): Promise<SuiteRun> => {
      try {
        return await work.scan(url);
      } catch (error) {
        if (!(error instanceof SiteUnreachableError)) {
          trouble =
            error instanceof Error
              ? error
              : new Error('The scan failed.', { cause: error });
        }
        throw error;
      }
    };
    const limits = this.#limits.scanLimits(this.#limits.readLimits(work.env));
    const { live } = work;
    if (job.kind === 'recheck') {
      if (!(await this.#disabled.isRepoDisabled(job.repo))) {
        await this.#runner.checkSite(
          job.userId,
          { host: job.host, repo: job.repo, sha: null },
          { kind: 'scheduled', limits, live, run },
        );
      }
    } else {
      if (!this.#github.config) {
        sink.error('suite job dropped: GitHub is not set up');
        return;
      }
      await this.#handler.handleDeployment(
        job.installationId,
        job.userId,
        job.deployed,
        {
          limits,
          live,
          run,
          ...(job.appUrl ? { appUrl: job.appUrl } : {}),
          ...(job.force ? { force: true } : {}),
        },
      );
    }
    if (trouble) {
      throw trouble;
    }
  }
}
