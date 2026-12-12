/**
 * @packageDocumentation
 *
 * Reading an installation: list its repositories and find out which are
 * deployed web applications and where. Settling those hosts as the person's
 * domains is the work of the `sync-repository-deployments` workflow.
 */

import type { AnalysedRepo } from '../repositories/links';
import type { DeploymentDetector } from './detector';
import type { ConfigReader } from '../ports';
import type { GitHubClient, Repo } from '@/lib/github';

/** How many repositories are read at once, to stay inside a request's limits. */
const CONCURRENCY = 10;

/** The most repositories read per installation in one sync. */
export const MAX_REPOS = 300;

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

/** What reading one installation found. */
export interface InstallationReading {
  /** Every repository the installation lists, archived ones too. */
  readonly listed: readonly Repo[];
  /** What reading each repository that is not archived found. */
  readonly analysed: readonly Analysis[];
}

/** Reads the repositories of installations. */
export class GithubSyncService {
  readonly #detector: DeploymentDetector;
  readonly #configs: ConfigReader;

  /**
   * Make the service.
   *
   * @param detector - works out where a repository is deployed
   * @param configs - reads a repository's configuration file
   */
  public constructor(detector: DeploymentDetector, configs: ConfigReader) {
    this.#detector = detector;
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
   * installation token, up to {@link MAX_REPOS} of them.
   *
   * @param api - the installation's client
   * @returns every repository listed and what reading each found
   */
  public async analyseInstallation(
    api: GitHubClient,
  ): Promise<InstallationReading> {
    const listed = await api.repositories();
    const repos = listed.filter((repo) => !repo.archived).slice(0, MAX_REPOS);
    const analysed = await inBatches(repos, async (repo) =>
      this.analyseRepo(api, repo),
    );
    return { listed, analysed };
  }
}
