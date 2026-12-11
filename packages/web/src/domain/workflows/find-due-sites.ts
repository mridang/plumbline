/**
 * @packageDocumentation
 *
 * The sites the cron trigger re-checks: the ones found through GitHub that were
 * last checked before a cutoff, leaving out the repositories whose checks are
 * off.
 *
 * This is a read model, an exception to the rule that a workflow reads no
 * table. It joins `domains` with `disabled_repos` and `config_disabled_repos`
 * in the same query as before, unchanged, because a repository whose checks are
 * off cannot be left out of the list without it. It is listed in the pull
 * request for follow-up.
 */

import { and, asc, isNotNull, lt, notInArray } from 'drizzle-orm';

import {
  configDisabledRepos,
  disabledRepos,
  domains,
} from '@/domain/db/schema';
import type { Database } from '@/lib/cloudflare';

/** A site found through GitHub, with the person it belongs to. */
export interface DueSite {
  readonly user_id: number;
  readonly host: string;
  readonly repo: string | null;
}

/** Finds the sites that are due for a check. */
export class FindDueSites {
  constructor(private readonly db: Database) {}

  /**
   * The sites found through GitHub (those with a repository) that were last
   * checked before `cutoff` or never, the longest-waiting first. It reads the
   * few rows it returns: each domain keeps the time of its last check, in an
   * index of just these sites.
   *
   * @param cutoff - sites last checked before this time are due
   * @param limit - the most sites to return
   * @returns the due sites
   */
  async of(cutoff: string, limit: number): Promise<DueSite[]> {
    return this.db
      .select({
        user_id: domains.user_id,
        host: domains.host,
        repo: domains.repo,
      })
      .from(domains)
      .where(
        and(
          isNotNull(domains.repo),
          lt(domains.checked_at, cutoff),
          // A repository whose checks are off is never re-checked.
          notInArray(
            domains.repo,
            this.db.select({ repo: disabledRepos.repo }).from(disabledRepos),
          ),
          notInArray(
            domains.repo,
            this.db
              .select({ repo: configDisabledRepos.repo })
              .from(configDisabledRepos),
          ),
        ),
      )
      .orderBy(asc(domains.checked_at), asc(domains.host), asc(domains.user_id))
      .limit(limit);
  }
}
