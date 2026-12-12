/**
 * @packageDocumentation
 *
 * Which of the repositories a person can see have their checks turned off, by
 * the switch or by their own `plumbline.yaml`. Anyone with access sees the flag,
 * since it belongs to the repository.
 *
 * This is a read model, an exception to the rule that a workflow reads no
 * table. It reads `disabled_repos`, `config_disabled_repos`, `domains` and
 * `user_repositories` in the same queries as before, unchanged, because the
 * repositories a person sees cannot be listed without a schema change. It is
 * listed in the pull request for follow-up.
 */

import { and, eq, inArray, or, sql } from 'drizzle-orm';

import {
  configDisabledRepos,
  disabledRepos,
  domains,
  userRepositories,
} from '@/domain/db/schema';
import { AccessWindow } from '@/domain/modules/repositories';
import type { SQL } from 'drizzle-orm';
import type { Database } from '@/lib/cloudflare';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

const accessWindow = new AccessWindow();

/** The repositories a person sees that have their checks turned off. */
export interface DisabledRepos {
  /** Off by the switch or by the file. */
  readonly disabled: Set<string>;
  /** Off by the repository's own `plumbline.yaml`. */
  readonly byFile: Set<string>;
}

/**
 * The condition that a repository column names a repository the person has a
 * site in, or one GitHub let them see.
 *
 * @param db - the database
 * @param column - the column holding a repository's name
 * @param userId - the person
 * @param now - the time access is judged at, in milliseconds
 * @returns the condition
 */
function visibleTo(
  db: Database,
  column: SQLiteColumn,
  userId: number,
  now: number,
): SQL {
  return or(
    inArray(
      column,
      db
        .select({ repo: domains.repo })
        .from(domains)
        .where(eq(domains.user_id, userId)),
    ),
    inArray(
      column,
      db
        .select({ repo: userRepositories.repo })
        .from(userRepositories)
        .where(
          and(
            eq(userRepositories.user_id, userId),
            sql`${userRepositories.granted_at} > ${accessWindow.cutoffOf(now)}`,
          ),
        ),
    ),
  )!;
}

/** Lists the repositories of a person that have their checks turned off. */
export class FindDisabledRepos {
  constructor(private readonly db: Database) {}

  /**
   * Which of the repositories the person can see are off: by the switch or by
   * their file together, and by their file alone.
   *
   * @param userId - the person
   * @param now - the time access is judged at, in milliseconds
   * @returns the two sets
   */
  async of(userId: number, now = Date.now()): Promise<DisabledRepos> {
    const [switched, files] = await Promise.all([
      this.db
        .select({ repo: disabledRepos.repo })
        .from(disabledRepos)
        .where(
          or(
            eq(disabledRepos.user_id, userId),
            visibleTo(this.db, disabledRepos.repo, userId, now),
          ),
        ),
      this.db
        .select({ repo: configDisabledRepos.repo })
        .from(configDisabledRepos)
        .where(visibleTo(this.db, configDisabledRepos.repo, userId, now)),
    ]);
    const byFile = new Set(files.map((row) => row.repo));
    return {
      disabled: new Set(switched.map((row) => row.repo)).union(byFile),
      byFile,
    };
  }
}
