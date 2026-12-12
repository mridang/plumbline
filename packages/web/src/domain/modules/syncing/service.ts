/**
 * @packageDocumentation
 *
 * Reading an installation: list its repositories and find out which are
 * deployed web applications and where. The detector that finds the hosts and
 * the reader of a repository's configuration file come in through ports.
 * Settling the hosts as the person's domains is the work of the
 * `sync-repository-deployments` workflow.
 */

import { MAX_REPOS } from './model';
import type { Analysis, InstallationReading } from './model';
import type { ConfigReader, DeploymentFinder } from './ports';
import type { GitHubClient, Repo } from '@/lib/github';

/** How many repositories are read at once, to stay inside a request's limits. */
const CONCURRENCY = 10;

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

/** Reads the repositories of installations. */
export class GithubSyncService {
  readonly #detector: DeploymentFinder;
  readonly #configs: ConfigReader;

  /**
   * Make the service.
   *
   * @param detector - works out where a repository is deployed
   * @param configs - reads a repository's configuration file
   */
  public constructor(detector: DeploymentFinder, configs: ConfigReader) {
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
