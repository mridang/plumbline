/**
 * @packageDocumentation
 *
 * The store of who can see which repository, over `user_repositories`.
 */

import { and, eq, gt, sql } from 'drizzle-orm';

import { AccessWindow, MAX_REPOSITORIES } from './model';
import { userRepositories } from './schema';
import type { Database } from '@/lib/cloudflare';

/**
 * Who can see which repository. A person signed in with GitHub is shown the
 * repositories of the installed app that GitHub says they can reach, and the
 * dashboard then shows every site of those repositories, not only the ones
 * they added themselves. What is kept is a snapshot taken at sign-in and
 * honoured only for the window in `model.ts`.
 */
export class AccessRepository {
  readonly #db: Database;
  readonly #window = new AccessWindow();

  /**
   * Make the store.
   *
   * @param db - the database the table is in
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Replace the repositories a person can see with `repos`. It is one batch,
   * so the old rows go and the new ones come in together, however many there
   * are: one statement reads them out of a JSON list. Repeats are kept once
   * and no more than the limit in `model.ts` are kept.
   *
   * @param userId - the person's id
   * @param repos - the repositories GitHub says they can reach
   * @param at - when GitHub said so, as an ISO timestamp
   */
  public async replaceAccess(
    userId: number,
    repos: readonly string[],
    at = new Date().toISOString(),
  ): Promise<void> {
    const names = [...new Set(repos)].slice(0, MAX_REPOSITORIES);
    await this.#db.batch([
      this.#db
        .delete(userRepositories)
        .where(eq(userRepositories.user_id, userId)),
      this.#db
        .insert(userRepositories)
        .select(
          sql`select ${userId}, value, ${at} from json_each(${JSON.stringify(names)})`,
        ),
    ]);
  }

  /**
   * The people who can see `repo`, found by an index on the repository.
   *
   * @param repo - the repository's full name
   * @param now - the present, in milliseconds; access older than the window is ignored
   * @param limit - the most people to return
   * @returns their ids
   */
  public async peopleWithAccess(
    repo: string,
    now = Date.now(),
    limit = 25,
  ): Promise<number[]> {
    const rows = await this.#db
      .select({ user_id: userRepositories.user_id })
      .from(userRepositories)
      .where(
        and(
          eq(userRepositories.repo, repo),
          gt(userRepositories.granted_at, this.#window.cutoffOf(now)),
        ),
      )
      .limit(limit);
    return rows.map((row) => row.user_id);
  }
}
