/**
 * @packageDocumentation
 *
 * The access module's service: who may see which repository, as GitHub last
 * said when each person signed in.
 */

import { AccessWindow } from './model';
import { AccessRepository } from './repository';
import type { Database } from '@/lib/cloudflare';

/**
 * Keeps, and answers questions about, the snapshot of the repositories each
 * person can reach. Build it once per database through `services()`.
 */
export class AccessService {
  /** The window that decides how old a snapshot may be and still count. */
  public readonly window = new AccessWindow();
  readonly #repository: AccessRepository;

  /**
   * Make the service.
   *
   * @param db - the database the access table is in
   */
  public constructor(db: Database) {
    this.#repository = new AccessRepository(db);
  }

  /**
   * Replace the repositories a person can see with the ones GitHub just
   * named. Repeats are kept once, and no more than the limit are kept.
   *
   * @param userId - the person's id
   * @param repos - the repositories GitHub says they can reach
   * @param at - when GitHub said so, as an ISO timestamp
   */
  public async replaceAccess(
    userId: number,
    repos: readonly string[],
    at?: string,
  ): Promise<void> {
    await this.#repository.replaceAccess(userId, repos, at);
  }

  /**
   * The people who can see a repository right now, leaving out anyone whose
   * snapshot is older than the window.
   *
   * @param repo - the repository's full name
   * @param now - the present, in milliseconds
   * @param limit - the most people to return
   * @returns their ids
   */
  public async peopleWithAccess(
    repo: string,
    now?: number,
    limit?: number,
  ): Promise<number[]> {
    return this.#repository.peopleWithAccess(repo, now, limit);
  }
}
