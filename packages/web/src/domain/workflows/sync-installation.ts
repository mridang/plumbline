/**
 * @packageDocumentation
 *
 * Reads one installation as the app and remembers when it was read.
 */

import type { GithubService } from '@/domain/modules/github';
import type {
  SyncRepositoryDeployments,
  SyncResult,
} from './sync-repository-deployments';

/** What the workflow is made of. */
export interface SyncInstallationDependencies {
  /** Acts as the app on an installation. */
  readonly github: Pick<GithubService, 'installationClient' | 'links'>;
  /** Reads an installation's repositories and settles their sites. */
  readonly sync: Pick<SyncRepositoryDeployments, 'run'>;
}

/** Reads an installation as the app. */
export class SyncInstallation {
  readonly #d: SyncInstallationDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: SyncInstallationDependencies) {
    this.#d = deps;
  }

  /**
   * Read one installation as the app and store what was found.
   *
   * @param userId - the person's id
   * @param installationId - the installation
   * @returns what was read
   */
  public async run(
    userId: number,
    installationId: number,
  ): Promise<SyncResult> {
    const result = await this.#d.sync.run(
      userId,
      installationId,
      await this.#d.github.installationClient(installationId),
    );
    await this.#d.github.links.touchInstallation(installationId);
    return result;
  }
}
