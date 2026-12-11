/**
 * @packageDocumentation
 *
 * Reads every installation a person owns, one after another. A failing one is
 * skipped, not fatal, and said to the person.
 */

import { sink } from '@/utils/log';
import type { GithubService } from '@/domain/modules/github';
import type { SyncInstallation } from './sync-installation';
import type { SyncResult } from './sync-repository-deployments';

/** What reading every installation found, and why any of them could not be read. */
export interface SyncAllResult extends SyncResult {
  /** One line per installation that failed, for showing to the person. */
  readonly failures: readonly string[];
}

/** What the workflow is made of. */
export interface SyncAccountRepositoriesDependencies {
  /** The installations a person owns. */
  readonly github: Pick<GithubService, 'links'>;
  /** Reads one installation as the app. */
  readonly installation: Pick<SyncInstallation, 'run'>;
}

/** Reads every installation of a person. */
export class SyncAccountRepositories {
  readonly #d: SyncAccountRepositoriesDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: SyncAccountRepositoriesDependencies) {
    this.#d = deps;
  }

  /**
   * Read every installation the person owns. A failing one is skipped, not fatal.
   *
   * @param userId - the person's id
   * @returns what was read
   */
  public async run(userId: number): Promise<SyncAllResult> {
    const installations = await this.#d.github.links.listInstallations(userId);
    const { total, failures } = await installations.reduce(
      async (previous, installation) => {
        const state = await previous;
        try {
          const result = await this.#d.installation.run(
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
