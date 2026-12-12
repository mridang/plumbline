/**
 * @packageDocumentation
 *
 * Whether a person has a site in a repository on their dashboard: one they
 * added, or one of a repository GitHub let them see. Only such a repository can
 * be switched, so nobody can fill the table with names.
 *
 * This is a read model, an exception to the rule that a workflow reads no
 * table. It reads `domains` and `user_repositories` in the same query as
 * before, unchanged, because the two cannot be told apart without a schema
 * change. It is listed in the pull request for follow-up.
 */

import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { domains, userRepositories } from '@/domain/db/schema';
import { AccessWindow } from '@/domain/modules/repositories';
import type { Database } from '@/lib/cloudflare';

const accessWindow = new AccessWindow();

/** Tells whether a person can see a repository. */
export class FindVisibleRepo {
  constructor(private readonly db: Database) {}

  /**
   * Whether the person has a site in `repo` on their dashboard.
   *
   * @param userId - the person
   * @param repo - the repository's full name
   * @param now - the time access is judged at, in milliseconds
   * @returns true when they can see it
   */
  async canSee(
    userId: number,
    repo: string,
    now = Date.now(),
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: domains.id })
      .from(domains)
      .where(
        and(
          eq(domains.repo, repo),
          or(
            eq(domains.user_id, userId),
            inArray(
              domains.repo,
              this.db
                .select({ repo: userRepositories.repo })
                .from(userRepositories)
                .where(
                  and(
                    eq(userRepositories.user_id, userId),
                    sql`${userRepositories.granted_at} > ${accessWindow.cutoffOf(now)}`,
                  ),
                ),
            ),
          ),
        ),
      )
      .limit(1);
    return row !== undefined;
  }
}
