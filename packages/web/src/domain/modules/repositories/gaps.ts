/**
 * @packageDocumentation
 *
 * The environments of a repository whose latest successful deployment reported
 * no usable address. A deployment without an address cannot name a site, so the
 * repository page says so and how to fix it; the note goes as soon as that
 * environment reports an address. One row for each repository and environment.
 */

import { and, asc, eq } from 'drizzle-orm';

import { deployUrlGaps } from './schema';
import type { Database } from '@/lib/cloudflare';

/** Reads and writes deploy gaps rows through one database. */
export class DeployGapRepository {
  constructor(private readonly db: Database) {}

  /** Note that the environment's latest deployment reported no address. */
  async noteGap(
    repo: string,
    environment: string,
    timestamp = new Date().toISOString(),
  ): Promise<void> {
    await this.db
      .insert(deployUrlGaps)
      .values({ repo, environment, seen_at: timestamp })
      .onConflictDoUpdate({
        target: [deployUrlGaps.repo, deployUrlGaps.environment],
        set: { seen_at: timestamp },
      });
  }

  /** Forget the note: the environment reported an address. */
  async clearGap(repo: string, environment: string): Promise<void> {
    await this.db
      .delete(deployUrlGaps)
      .where(
        and(
          eq(deployUrlGaps.repo, repo),
          eq(deployUrlGaps.environment, environment),
        ),
      );
  }

  /** The environments of the repository that reported no address, by name. */
  async listGaps(repo: string): Promise<string[]> {
    const rows = await this.db
      .select({ environment: deployUrlGaps.environment })
      .from(deployUrlGaps)
      .where(eq(deployUrlGaps.repo, repo))
      .orderBy(asc(deployUrlGaps.environment));
    return rows.map((row) => row.environment);
  }
}
