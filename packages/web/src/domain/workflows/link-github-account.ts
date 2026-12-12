/**
 * @packageDocumentation
 *
 * What a person's GitHub sign-in leads to: the repositories they can reach
 * through the app are read from GitHub with their token and stored as the
 * repositories they may see, so the dashboard shows what GitHub says now.
 */

import type { GithubService } from '@/domain/modules/github';
import type { RepositoriesService } from '@/domain/modules/repositories';

/** What the workflow is made of. */
export interface LinkGithubAccountDependencies {
  /** Reads what a person can reach from GitHub. */
  readonly github: Pick<GithubService, 'reachableRepositories'>;
  /** Stores which repositories a person may see. */
  readonly repositories: Pick<RepositoriesService, 'access'>;
}

/** Stores the repositories a person reaches after they sign in with GitHub. */
export class LinkGithubAccount {
  readonly #d: LinkGithubAccountDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: LinkGithubAccountDependencies) {
    this.#d = deps;
  }

  /**
   * Read the repositories the person can reach with their token and store them.
   *
   * @param appUserId - the app's id for the person
   * @param accessToken - their GitHub token
   */
  public async run(appUserId: number, accessToken: string): Promise<void> {
    await this.#d.repositories.access.replaceAccess(
      appUserId,
      await this.#d.github.reachableRepositories(accessToken),
    );
  }
}
