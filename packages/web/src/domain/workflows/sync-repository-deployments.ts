/**
 * @packageDocumentation
 *
 * Reading an installation: the GitHub module lists its repositories and finds
 * which are deployed web applications and where; the domains module settles
 * each repository's sites; the repositories found are remembered. Runs when the
 * person connects, when GitHub says the installation changed, and when they ask
 * for a refresh.
 */

import { MAX_REPOS } from '@/domain/modules/github';
import type { GitHubClient } from '@/lib/github';
import type { AnalysedRepo, GithubService } from '@/domain/modules/github';
import type { DomainsService } from '@/domain/modules/domains';
import type { SitesService } from '@/domain/modules/sites';

/** What a sync found. */
export interface SyncResult {
  /** Repositories read. */
  readonly repositories: number;
  /** Repositories that are deployed web applications. */
  readonly deployed: number;
  /** Domains newly added for the person. */
  readonly domainsAdded: number;
}

/** What the workflow is made of. */
export interface SyncRepositoryDeploymentsDependencies {
  /** Reads installations and remembers what was found. */
  readonly github: Pick<GithubService, 'analyseInstallation' | 'links'>;
  readonly domains: Pick<DomainsService, 'repository'>;
  /** Settles a repository's sites from what its sources say. */
  readonly sites: Pick<SitesService, 'settle'>;
}

/** Reads an installation's repositories and settles the sites of each. */
export class SyncRepositoryDeployments {
  readonly #d: SyncRepositoryDeploymentsDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: SyncRepositoryDeploymentsDependencies) {
    this.#d = deps;
  }

  /**
   * Read an installation's repositories (archived ones are skipped) with an
   * installation token, store what was found, and settle each repository's
   * sites as domains of the owner, up to the number of domains a person may
   * keep. A repository that was deleted, or taken out of the app, takes its
   * sites off the dashboard.
   *
   * @param userId - the person
   * @param installationId - the installation
   * @param api - the installation's client
   * @returns what was read
   */
  public async run(
    userId: number,
    installationId: number,
    api: GitHubClient,
  ): Promise<SyncResult> {
    const { github, domains, sites } = this.#d;
    const { listed, analysed } = await github.analyseInstallation(api);
    // Settle each repository's sites from what its file and routes say, and what
    // its deployments have already reported (those are in the database).
    const { domainsAdded, settled } = await analysed.reduce(
      async (previous, repo) => {
        const state = await previous;
        const { added, hosts } = await sites.settle(userId, repo.full_name, {
          declared: repo.declared,
          fallback: repo.fallback,
        });
        return {
          domainsAdded: state.domainsAdded + added,
          settled: [
            ...state.settled,
            {
              full_name: repo.full_name,
              default_branch: repo.default_branch,
              hosts,
            },
          ],
        };
      },
      Promise.resolve({ domainsAdded: 0, settled: [] as AnalysedRepo[] }),
    );
    await github.links.saveRepos(userId, installationId, settled);
    // An archived repository still exists, so its sites stay, and a listing cut
    // short by the limit proves nothing about the rest.
    if (listed.length < MAX_REPOS) {
      const stored = await github.links.listRepos(userId);
      const names = new Set(listed.map((repo) => repo.full_name)).union(
        new Set(stored.map((repo) => repo.full_name)),
      );
      await domains.repository.removeSitesOfMissingRepos(userId, names);
    }
    return {
      repositories: analysed.length,
      deployed: settled.filter((repo) => repo.hosts.length > 0).length,
      domainsAdded,
    };
  }
}
