/**
 * @packageDocumentation
 *
 * What a repository's badge reads: the standing of the sites found in the
 * repository, from the columns the last checks left on `domains`, through
 * `idx_domains_repo`, so only those sites are read.
 */

import { eq } from 'drizzle-orm';

import { stateOf } from '@/domain/modules/live';
import { domains } from '@/domain/db/schema';
import type { Database } from '@/domain/db';
import type { ScoredSite } from './scorer';

/** Reads and writes badge rows through one database. */
export class BadgeRepository {
  constructor(private readonly db: Database) {}

  /** The sites of a repository, with how each stands. */
  async sitesOfRepo(repo: string, now = Date.now()): Promise<ScoredSite[]> {
    const rows = await this.db
      .select({
        checking_since: domains.checking_since,
        errors: domains.errors,
        warnings: domains.warnings,
        reachable: domains.reachable,
      })
      .from(domains)
      .where(eq(domains.repo, repo));
    return rows.map((row) => ({
      state: stateOf(row, now),
      errors: row.errors ?? 0,
      warnings: row.warnings ?? 0,
    }));
  }
}
