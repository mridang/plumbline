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
 *
 * Orchestration, listed exception: the order of what it does (whether checks
 * are off, the rules, the file's `enabled` flag, the sites, the run, the
 * issues) is the behaviour, so the steps are kept as they were. The live
 * site's reporting is in `publish-check-issue.ts` and the preview's check in
 * `check-preview.ts`.
 */

import { sink } from '@/utils/log';

import type { GitHubClient } from '@/lib/github';
import type { Deployment, GithubService } from '@/domain/modules/github';
import type {
  DeployGapRepository,
  DisabledRepository,
} from '@/domain/modules/repositories';
import type { SitesService } from '@/domain/modules/sites';
import type { SuitePublisher } from '@/domain/modules/issues';
import type { SiteAddressParser } from '@/domain/modules/addresses';
import type { GlobMatcher } from '@/domain/modules/globs';
import type {
  DeploymentRules,
  DeploymentRulesReader,
} from '@/domain/modules/loader';
import type { CheckPreview } from './check-preview';
import type { CheckSites, RunDeps } from './check-sites';
import type { PublishCheckIssues } from './publish-check-issue';

/** What the workflow is made of. */
export interface HandleDeploymentDependencies {
  readonly deployGaps: DeployGapRepository;
  readonly disabled: DisabledRepository;
  readonly github: Pick<GithubService, 'installationClient'>;
  readonly reconciler: Pick<SitesService, 'reconcile'>;
  readonly rulesReader: DeploymentRulesReader;
  readonly publisher: SuitePublisher;
  readonly globs: GlobMatcher;
  readonly addresses: SiteAddressParser;
  readonly checkSites: CheckSites;
  readonly publishCheckIssues: PublishCheckIssues;
  readonly checkPreview: CheckPreview;
}

/** Handles the successful deployments of the repositories the app is installed on. */
export class HandleDeployment {
  readonly #d: HandleDeploymentDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services and steps it works with
   */
  public constructor(deps: HandleDeploymentDependencies) {
    this.#d = deps;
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
    await this.#d.reconciler.reconcile(userId, deployed.repo, {
      declared: rules.read ? rules.sites : null,
      ...(address?.ok
        ? { deployed: { environment: deployed.name, host: address.host } }
        : {}),
    });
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
   * Handles one successful deployment of an installation's repository. A live
   * site is checked under the production rules, a preview under the preview
   * rules.
   *
   * @param installationId - the GitHub installation the repository belongs to
   * @param userId - the person the repository belongs to
   * @param deployed - the deployment
   * @param deps - what the run can be given in place of the real thing
   */
  public async run(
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
    const rules = await this.#d.rulesReader.rulesFor(api, deployed);
    if (deployed.environment === 'production') {
      if (await this.#applyEnabledFlag(api, deployed, rules, fileOff, deps)) {
        return;
      }
      try {
        await this.#settleSites(userId, deployed, rules);
      } catch (error) {
        sink.error('settling the sites failed', deployed.repo, error);
      }
      const outcomes = await this.#d.checkSites.checkDeployment(
        userId,
        deployed,
        { ...deps, levels: rules.levels },
      );
      await this.#d.publishCheckIssues.run(
        api,
        userId,
        deployed,
        rules,
        outcomes,
        deps,
      );
    } else if (rules.read && !rules.enabled) {
      // A branch whose file turns checks off is not checked; nothing is remembered.
    } else {
      await this.#d.checkPreview.run(api, userId, deployed, rules, deps);
    }
  }
}
