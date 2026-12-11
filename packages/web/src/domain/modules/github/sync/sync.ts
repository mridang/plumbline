/**
 * @packageDocumentation
 *
 * Reading an installation: list its repositories, find out which are deployed
 * web applications and where, remember them, and add the hosts as domains the
 * person's checks run against. Runs when the person connects, when GitHub says
 * the installation changed, and when they ask for a refresh.
 */

import { sink } from '@/utils/log';
import type { SuiteService } from '@/domain/suite';

import type { AnalysedRepo, GithubRepository } from '../repositories/links';
import type { DomainRepository } from '@/domain/modules/domains';
import type { DeploymentDetector } from './detector';
import type { GithubApiClient } from '../api-client';
import type { GitHubClient, Repo } from '@/lib/github';
import type { SiteReconciler } from './reconciler';

/** How many repositories are read at once, to stay inside a request's limits. */
const CONCURRENCY = 10;

/** The most repositories read per installation in one sync. */
export const MAX_REPOS = 300;

/** What a sync found. */
export interface SyncResult {
  /** Repositories read. */
  readonly repositories: number;
  /** Repositories that are deployed web applications. */
  readonly deployed: number;
  /** Domains newly added for the person. */
  readonly domainsAdded: number;
}

/** What reading one repository found. */
export interface Analysis extends AnalysedRepo {
  /**
   * The hosts the Wrangler routes and the Website field suggest; null when the
   * repository could not be read, so a GitHub hiccup cannot drop its sites.
   */
  readonly fallback: readonly string[] | null;
  /**
   * The hosts the repository's `plumbline.yaml` declares as sites; null when
   * the file could not be read (or the repository is a fork, whose file is the
   * upstream project's).
   */
  readonly declared: readonly string[] | null;
}

/** What reading every installation found, and why any of them could not be read. */
export interface SyncAllResult extends SyncResult {
  /** One line per installation that failed, for showing to the person. */
  readonly failures: readonly string[];
}

/** Run `work` over `items` a few at a time, keeping the order of the results. */
async function inBatches<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const groups = Array.from(
    { length: Math.ceil(items.length / CONCURRENCY) },
    (_, group) => items.slice(group * CONCURRENCY, (group + 1) * CONCURRENCY),
  );
  return groups.reduce(
    async (previous, group) => [
      ...(await previous),
      ...(await Promise.all(group.map(async (item) => work(item)))),
    ],
    Promise.resolve<R[]>([]),
  );
}

/** Reads installations and settles the sites of their repositories. */
export class GithubSyncService {
  readonly #github: GithubRepository;
  readonly #domains: DomainRepository;
  readonly #reconciler: SiteReconciler;
  readonly #detector: DeploymentDetector;
  readonly #api: GithubApiClient;
  readonly #configs: Pick<SuiteService, 'loadConfig'>;

  /**
   * Make the service.
   *
   * @param github - what is known of the person's GitHub link
   * @param domains - the person's sites
   * @param reconciler - settles a repository's sites
   * @param detector - works out where a repository is deployed
   * @param api - talks to GitHub as the app
   * @param configs - reads a repository's configuration file
   */
  public constructor(
    github: GithubRepository,
    domains: DomainRepository,
    reconciler: SiteReconciler,
    detector: DeploymentDetector,
    api: GithubApiClient,
    configs: Pick<SuiteService, 'loadConfig'>,
  ) {
    this.#github = github;
    this.#domains = domains;
    this.#reconciler = reconciler;
    this.#detector = detector;
    this.#api = api;
    this.#configs = configs;
  }

  /**
   * Read one repository: the sites its file declares and the ones its Wrangler
   * routes and Website field suggest. `hosts` is the fallback until the sites are
   * settled by {@link GithubSyncService.syncInstallation}.
   */
  public async analyseRepo(
    api: GitHubClient,
    repo: Readonly<Repo>,
  ): Promise<Analysis> {
    // A repository that cannot be read right now says nothing about its sites.
    const paths = await api
      .filePaths(repo.full_name, repo.default_branch)
      .catch(() => null);
    const fallback =
      paths === null
        ? null
        : await this.#detector
            .deploymentHosts({
              paths,
              read: async (path) =>
                api.file(repo.full_name, path, repo.default_branch),
              // A fork carries the upstream project's website, which is not this account's site.
              homepage: repo.fork ? null : repo.homepage,
            })
            .catch(() => null);
    const declared =
      fallback === null || repo.fork
        ? null
        : await this.#configs
            .loadConfig(api, repo.full_name, repo.default_branch)
            .then(({ loaded, unreadable }) =>
              unreadable === null ? (loaded?.sites ?? []) : null,
            )
            .catch(() => null);
    return {
      full_name: repo.full_name,
      default_branch: repo.default_branch,
      hosts: fallback ?? [],
      fallback,
      declared,
    };
  }

  /**
   * Read an installation's repositories (archived ones are skipped) with an
   * installation token, store what was found, and settle each repository's
   * sites as domains of the owner (see `sites.ts`), up to the number of domains a
   * person may keep.
   */
  public async syncInstallation(
    userId: number,
    installationId: number,
    api: GitHubClient,
  ): Promise<SyncResult> {
    const listed = await api.repositories();
    const repos = listed.filter((repo) => !repo.archived).slice(0, MAX_REPOS);
    const analysed = await inBatches(repos, async (repo) =>
      this.analyseRepo(api, repo),
    );
    // Settle each repository's sites from what its file and routes say, and what
    // its deployments have already reported (those are in the database).
    const { domainsAdded, settled } = await analysed.reduce(
      async (previous, repo) => {
        const state = await previous;
        const changes = await this.#reconciler.reconcile(
          userId,
          repo.full_name,
          {
            declared: repo.declared,
            fallback: repo.fallback,
          },
        );
        const sites = await this.#domains.listDomainsOfRepo(
          userId,
          repo.full_name,
        );
        const declared = repo.declared ?? [];
        const real =
          declared.length > 0 ||
          sites.some((site) => this.#reconciler.isReal(site));
        // What the repository is deployed on, even where the limit on a person's
        // domains kept a site off the dashboard.
        const deployedOn = new Set(sites.map((site) => site.host))
          .union(new Set(declared))
          .union(new Set(real ? [] : repo.fallback));
        return {
          domainsAdded: state.domainsAdded + changes.added.length,
          settled: [
            ...state.settled,
            {
              full_name: repo.full_name,
              default_branch: repo.default_branch,
              hosts: [...deployedOn],
            },
          ],
        };
      },
      Promise.resolve({ domainsAdded: 0, settled: [] as AnalysedRepo[] }),
    );
    await this.#github.saveRepos(userId, installationId, settled);
    // A repository that was deleted, or taken out of the app, takes its sites
    // off the dashboard. An archived one still exists, so its sites stay, and a
    // listing cut short by the limit proves nothing about the rest.
    if (listed.length < MAX_REPOS) {
      const stored = await this.#github.listRepos(userId);
      const names = new Set(listed.map((repo) => repo.full_name)).union(
        new Set(stored.map((repo) => repo.full_name)),
      );
      await this.#domains.removeSitesOfMissingRepos(userId, names);
    }
    return {
      repositories: analysed.length,
      deployed: settled.filter((repo) => repo.hosts.length > 0).length,
      domainsAdded,
    };
  }

  /** Read one installation as the app and store what was found. */
  public async syncAsApp(
    userId: number,
    installationId: number,
  ): Promise<SyncResult> {
    const result = await this.syncInstallation(
      userId,
      installationId,
      await this.#api.installationClient(installationId),
    );
    await this.#github.touchInstallation(installationId);
    return result;
  }

  /** Read every installation the person owns. A failing one is skipped, not fatal. */
  public async syncAll(userId: number): Promise<SyncAllResult> {
    const installations = await this.#github.listInstallations(userId);
    const { total, failures } = await installations.reduce(
      async (previous, installation) => {
        const state = await previous;
        try {
          const result = await this.syncAsApp(
            userId,
            installation.installation_id,
          );
          return {
            total: {
              repositories: state.total.repositories + result.repositories,
              deployed: state.total.deployed + result.deployed,
              domainsAdded: state.total.domainsAdded + result.domainsAdded,
            },
            failures: state.failures,
          };
        } catch (error) {
          sink.error('github sync failed', installation.installation_id, error);
          return {
            total: state.total,
            failures: [
              ...state.failures,
              `${installation.account_login}: ${error instanceof Error ? error.message : 'unknown error'}`,
            ],
          };
        }
      },
      Promise.resolve({
        total: { repositories: 0, deployed: 0, domainsAdded: 0 },
        failures: [] as string[],
      }),
    );
    return { ...total, failures };
  }
}
