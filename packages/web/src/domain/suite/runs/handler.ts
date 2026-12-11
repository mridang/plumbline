/**
 * @packageDocumentation
 *
 * What a successful deployment on GitHub starts. The repository's
 * `plumbline.yaml` is read at the deployed commit to find the rules; the
 * scanner container runs every check, and the rules say which count. A live
 * site is checked as its registered domains and each check that finds a problem
 * has an issue of its own; a preview is checked at the address the deployment
 * names and the findings go to a check run on the commit, which GitHub shows
 * on the pull request. Nothing here may fail the delivery: a problem reaching
 * GitHub is logged and the run goes on with the default rules.
 */

import { sink } from '@/utils/log';

import type { GitHubClient } from '@/lib/github';
import type { GithubService } from '@/domain/modules/github';
import type {
  DeployGapRepository,
  DisabledRepository,
} from '@/domain/modules/repositories';
import type {
  DomainRepository,
  DomainsService,
} from '@/domain/modules/domains';
import type {
  PreviewReportRepository,
  RunHistoryRepository,
} from '@/domain/modules/reports';
import type { Deployment, DeploymentRunner, Deps } from './runner';
import type { StoredFinding } from '../findings/diff';
import type { FindingDiffer } from '../findings/differ';
import type { GlobMatcher } from '../config/globs';
import type { PreviewBaseline } from '../findings/baseline';
import type { RepoConfigLoader } from '../config/loader';
import type { RuleEngine } from '../config/rules';
import type { RunDispatcher } from './dispatcher';
import type { SiteAddressParser } from '../config/addresses';
import type { ResolvedRules, SuiteConfig } from '../config/parser';
import type { SuitePublisher } from '../issues/publisher';

/** What the work can be given in place of the real thing, for tests. */
export interface RunDeps extends Deps {
  /** The app's public origin, for the link in a check to its report; no report is kept without it. */
  readonly appUrl?: string;
  /** Waits between two writes to GitHub; a short pause when not given. */
  readonly pause?: () => Promise<void>;
}

/** What the handler is made of. */
export interface DeploymentHandlerDeps {
  readonly runs: RunHistoryRepository;
  readonly domains: DomainRepository;
  readonly deployGaps: DeployGapRepository;
  readonly disabled: DisabledRepository;
  readonly previewReports: PreviewReportRepository;
  readonly github: Pick<GithubService, 'installationClient' | 'reconcileSites'>;
  readonly domainsService: Pick<DomainsService, 'parseHost'>;
  readonly configLoader: RepoConfigLoader;
  readonly suiteConfig: SuiteConfig;
  readonly runner: DeploymentRunner;
  readonly publisher: SuitePublisher;
  readonly dispatcher: RunDispatcher;
  readonly rules: RuleEngine;
  readonly baseline: PreviewBaseline;
  readonly globs: GlobMatcher;
  readonly differ: FindingDiffer;
  readonly addresses: SiteAddressParser;
}

/** The rules of a deployment, whether they were read from the file, and what the live site's rules ask for. */
type DeploymentRules = ResolvedRules & {
  readonly read: boolean;
  /** The checks the live site's rules ask for, to tell which findings of a preview can be compared with it. */
  readonly liveChecks: ReadonlySet<string>;
};

/** Handles the successful deployments of the repositories the app is installed on. */
export class DeploymentHandler {
  readonly #d: DeploymentHandlerDeps;

  /**
   * Make the handler.
   *
   * @param deps - the repositories and services it works with
   */
  public constructor(deps: DeploymentHandlerDeps) {
    this.#d = deps;
  }

  /** The rules for a deployment: those in the repository's file at that commit, or the defaults. */
  async #rulesFor(
    api: GitHubClient | null,
    deployed: Readonly<Deployment>,
  ): Promise<DeploymentRules> {
    const config = this.#d.suiteConfig;
    if (!api || !deployed.sha) {
      return {
        ...config.resolveRules(null, deployed.environment),
        read: false,
        liveChecks: new Set(
          config.resolveRules(null, 'production').levels.keys(),
        ),
      };
    }
    const { loaded, unreadable } = await this.#d.configLoader.loadConfig(
      api,
      deployed.repo,
      deployed.sha,
    );
    const rules = config.resolveRules(loaded, deployed.environment);
    const liveChecks = new Set(
      config.resolveRules(loaded, 'production').levels.keys(),
    );
    // `read` is false when the file could not be read, so what it says is not known.
    return unreadable
      ? {
          ...rules,
          problems: [...rules.problems, unreadable],
          read: false,
          liveChecks,
        }
      : { ...rules, read: true, liveChecks };
  }

  /**
   * Settles the repository's sites from this deployment and its file, before the
   * run, so a new site is checked at once. A successful deployment of an
   * environment the file's `deployments.environments` allows (every one that is
   * not a preview, without it) names its site with its address; one that names
   * none cannot be told apart from any other, so it adds nothing and is noted for
   * the repository page, unless the file declares the sites itself. The sites
   * the file declares are kept current here too; a file that could not be read
   * changes none.
   */
  async #settleSites(
    userId: number,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
  ): Promise<void> {
    // A push of the file (`force`, no environment) is no deployment: it only
    // refreshes the sites the file declares.
    const isDeployment = deployed.name !== '';
    const named =
      isDeployment &&
      (rules.siteEnvironments === null ||
        this.#d.globs.matchesAny(rules.siteEnvironments, deployed.name));
    const address =
      named && deployed.url ? this.#d.addresses.parse(deployed.url) : null;
    if (isDeployment) {
      const declaresSites = rules.read && rules.sites.length > 0;
      await (!named || address?.ok || declaresSites
        ? this.#d.deployGaps.clearGap(deployed.repo, deployed.name)
        : this.#d.deployGaps.noteGap(deployed.repo, deployed.name));
    }
    await this.#d.github.reconcileSites(userId, deployed.repo, {
      declared: rules.read ? rules.sites : null,
      ...(address?.ok
        ? { deployed: { environment: deployed.name, host: address.host } }
        : {}),
    });
  }

  /**
   * The latest run of the live site a preview is a copy of, or null when there is
   * none to compare with (see `findings/baseline.ts` for how the site is found).
   */
  async #baselineOf(
    userId: number,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
  ): Promise<{ host: string; findings: readonly StoredFinding[] } | null> {
    const host = this.#d.baseline.baselineHost({
      environment: deployed.name,
      sites: await this.#d.domains.listDomainsOfRepo(userId, deployed.repo),
      mapping: rules.previews,
    });
    if (host === null) {
      return null;
    }
    const [run] = await this.#d.runs.latestRuns(userId, host, 1);
    return run ? { host, findings: run.findings } : null;
  }

  /** Closes the issues of a repository whose file turns its checks off; a failure is logged. */
  async #closeDisabledIssues(
    api: GitHubClient,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
    deps: RunDeps,
  ): Promise<void> {
    try {
      await this.#d.publisher.closeUndeployed(api, {
        repo: deployed.repo,
        hosts: new Set(),
        sha: deployed.sha,
        source: rules.source,
        pause:
          deps.pause ?? (async () => this.#d.publisher.pauseBetweenWrites()),
        reason: 'config',
      });
    } catch (error) {
      sink.error('closing issues of a disabled repository failed', error);
    }
  }

  /**
   * Applies the `enabled` flag of the repository's file to a live deployment or a
   * push of the file. Returns true when checks are off and the run must stop.
   * `enabled: false` is remembered (the repository's issues are closed once, with
   * a note); a file that no longer says it forgets it, and the run goes on. When
   * the file could not be read nothing changes: an unreadable file must not
   * resume checks the file turned off.
   */
  async #applyEnabledFlag(
    api: GitHubClient | null,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
    fileOff: boolean,
    deps: RunDeps,
  ): Promise<boolean> {
    if (!rules.read) {
      return fileOff;
    }
    if (!rules.enabled) {
      const added = await this.#d.disabled.disableRepoByFile(deployed.repo);
      if (added) {
        await this.#d.disabled.stopChecking(deployed.repo);
        if (api) {
          await this.#closeDisabledIssues(api, deployed, rules, deps);
        }
      }
      return true;
    }
    if (fileOff) {
      await this.#d.disabled.enableRepoByFile(deployed.repo);
    }
    return false;
  }

  /**
   * Checks the registered sites of the repository and reports each problem on
   * its own issue. The issues of checks the rules no longer ask for, and of sites
   * the repository no longer deploys, are closed.
   */
  async #checkLive(
    api: GitHubClient | null,
    userId: number,
    deployed: Readonly<Deployment>,
    rules: ResolvedRules,
    deps: RunDeps,
  ): Promise<void> {
    const publisher = this.#d.publisher;
    const outcomes = await this.#d.runner.checkDeployment(userId, deployed, {
      ...deps,
      levels: rules.levels,
    });
    const origin = api
      ? publisher.originOf(api, deployed.repo, deployed.sha)
      : undefined;
    // One budget for the whole repository, so a monorepo's first run is as calm
    // as a single site's.

    const budget = publisher.newBudget();
    const pause = deps.pause ?? (async () => publisher.pauseBetweenWrites());
    // eslint-disable-next-line functional/no-loop-statements -- sites are reported one after another so GitHub writes keep their order and pace
    for (const outcome of outcomes) {
      // Nothing to say about a site that was not looked at. A site that looks as
      // it did is still synced, because an issue may not match what it found
      // (the last update failed, or a person deleted it).
      if (!api || outcome.skipped || !outcome.url) {
        continue;
      }
      try {
        await publisher.syncIssues(api, {
          repo: deployed.repo,
          host: outcome.host,
          sha: deployed.sha,
          url: outcome.url,
          findings: outcome.findings ?? [],
          notRun: outcome.notRun ?? [],
          levels: rules.levels,
          origin,
          budget,
          pause,
          ...(deps.appUrl
            ? { pageUrl: `${deps.appUrl}/repos/${deployed.repo}` }
            : {}),
          level: rules.issues,
          source: rules.source,
          problems: rules.problems,
        });
      } catch (error) {
        sink.error('issue sync failed', deployed.repo, outcome.host, error);
      }
      if (rules.dispatch) {
        await this.#d.dispatcher.dispatchRun(api, {
          repo: deployed.repo,
          environment: 'production',
          url: outcome.url,
          sha: deployed.sha,
          findings: outcome.findings ?? [],
        });
      }
    }
    if (!api) {
      return;
    }
    try {
      await publisher.noteDeferred(api, deployed.repo, budget);
      // The sites the repository still deploys; the issues of any other are closed.
      const sites = await this.#d.domains.listDomainsOfRepo(
        userId,
        deployed.repo,
      );
      const hosts = new Set(sites.map((site) => site.host));
      await publisher.closeUndeployed(api, {
        repo: deployed.repo,
        hosts,
        sha: deployed.sha,
        source: rules.source,
        pause,
      });
    } catch (error) {
      sink.error('issue cleanup failed', deployed.repo, error);
    }
  }

  /**
   * Keeps what a preview's check found under a random id, and says where to read
   * it. Nothing is kept, and the check links to the preview itself, when the
   * app's origin is not known or the report cannot be stored.
   */
  async #keepReport(
    appUrl: string | undefined,
    report: Parameters<PreviewReportRepository['savePreviewReport']>[0],
  ): Promise<{ reportId?: string; reportUrl?: string; dataUrl?: string }> {
    if (!appUrl) {
      return {};
    }
    try {
      const id = await this.#d.previewReports.savePreviewReport(report);
      return {
        reportId: id,
        reportUrl: `${appUrl}/r/${id}`,
        dataUrl: `${appUrl}/api/previews/${id}`,
      };
    } catch (error) {
      sink.error('report not kept', report.repo, error);
      return {};
    }
  }

  /**
   * Checks the preview at the address the deployment names and reports it on the
   * commit. The check fails only for problems the change brought: the findings
   * are compared with the latest run of the live site the preview is a copy of.
   * Without such a site to compare with, any error fails it.
   */
  async #checkPreview(
    api: GitHubClient | null,
    userId: number,
    deployed: Readonly<Deployment>,
    rules: DeploymentRules,
    deps: RunDeps,
  ): Promise<void> {
    const { url, sha, repo } = deployed;
    if (!api || !url || !sha || !this.#d.domainsService.parseHost(url).ok) {
      return;
    }
    // A report is kept by commit: the same commit of the same preview is checked
    // once, however often its deployment is reported (unless the rules changed).
    if (
      !deps.force &&
      (await this.#d.previewReports.reportOfCommit(repo, sha, url))
    ) {
      return;
    }
    const checks = await (async () => {
      try {
        if (!deps.run) {
          throw new Error('No scanner is available.');
        }
        const outcome = await deps.run(url);
        return outcome.checks;
      } catch (error) {
        sink.error('preview run failed', repo, url, error);
        await this.#d.publisher
          .publishUnreachable(api, repo, sha, url)
          .catch((failure: unknown) => sink.error('check run failed', failure));
        return null;
      }
    })();
    if (!checks) {
      return;
    }
    const findings = this.#d.differ.findingsOf(
      this.#d.rules.applyLevels(checks, rules.levels),
    );
    const comparison = await this.#baselineOf(userId, deployed, rules)
      .then((baseline) =>
        baseline
          ? this.#d.baseline.compareWithBaseline(
              findings,
              { ...baseline, levels: rules.liveChecks },
              new Set(rules.levels.keys()),
            )
          : undefined,
      )
      .catch((error: unknown) => {
        // Without a baseline the preview is judged on its own, as it was before.
        sink.error('baseline not read', repo, error);
        return null;
      });
    const stored = await this.#keepReport(deps.appUrl, {
      repo,
      sha,
      url,
      findings,
    });
    try {
      await this.#d.publisher.publishCheckRun(api, {
        repo,
        sha,
        url,
        findings,
        ...(comparison ? { comparison } : {}),
        ...stored,
        source: rules.source,
        problems: rules.problems,
      });
    } catch (error) {
      sink.error('check run failed', repo, error);
    }
    if (rules.dispatch) {
      await this.#d.dispatcher.dispatchRun(api, {
        repo,
        environment: 'preview',
        url,
        sha,
        findings,
      });
    }
  }

  /**
   * Handles one successful deployment of an installation's repository. A live
   * site is checked under the production rules, a preview under the preview
   * rules.
   *
   * @param installationId - the GitHub installation the repository belongs to
   * @param userId - the person the repository belongs to
   * @param deployed - the deployment
   * @param deps - what the run can be given in place of the real thing
   */
  public async handleDeployment(
    installationId: number,
    userId: number,
    deployed: Readonly<Deployment>,
    deps: RunDeps = {},
  ): Promise<void> {
    // A preview with no address or commit has nothing to check or to report on.
    if (
      deployed.environment === 'preview' &&
      (!deployed.url || !deployed.sha)
    ) {
      return;
    }
    // Checks were turned off after this job was queued.
    if (await this.#d.disabled.isRepoSwitchedOff(deployed.repo)) {
      return;
    }
    // A repository whose file turns checks off is read only to see whether the
    // flag changed, which is what a push of the file (`force`) is for.
    const fileOff = await this.#d.disabled.isRepoFileDisabled(deployed.repo);
    if (fileOff && !deps.force) {
      return;
    }
    const api = await this.#d.github
      .installationClient(installationId)
      .catch((error: unknown) => {
        sink.error('github token failed', installationId, error);
        return null;
      });
    const rules = await this.#rulesFor(api, deployed);
    if (deployed.environment === 'production') {
      if (await this.#applyEnabledFlag(api, deployed, rules, fileOff, deps)) {
        return;
      }
      try {
        await this.#settleSites(userId, deployed, rules);
      } catch (error) {
        sink.error('settling the sites failed', deployed.repo, error);
      }
      await this.#checkLive(api, userId, deployed, rules, deps);
    } else if (rules.read && !rules.enabled) {
      // A branch whose file turns checks off is not checked; nothing is remembered.
    } else {
      await this.#checkPreview(api, userId, deployed, rules, deps);
    }
  }
}
