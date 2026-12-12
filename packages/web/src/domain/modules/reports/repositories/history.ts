/**
 * @packageDocumentation
 *
 * The runs the server makes of a host (after a deployment, on a schedule, when
 * the rules change), kept in `suite_runs`: writing one, pruning the oldest, and
 * reading the latest. Listing them with the reports a person made is
 * `runs.ts`. Every read is scoped by the owner.
 */

import { and, desc, eq, lte } from 'drizzle-orm';

import { suiteRuns } from '../schema';
import { RunFindings } from './findings';
import type { RunFinding } from './findings';
import type { ReportCounts } from './records';
import type { Database } from '@/lib/cloudflare';

const runFindings = new RunFindings();

/** How a server run started. */
export type SuiteRunKind = 'deployment' | 'scheduled' | 'config';

/** How many runs are kept for each host. */
export const RUNS_KEPT = 20;

/** A stored run, with its findings read out of the JSON column. */
export interface StoredRun {
  readonly id: number;
  readonly host: string;
  readonly repo: string | null;
  readonly sha: string | null;
  readonly status: number;
  readonly hash: string | null;
  /** Fingerprint of the rules the run applied. */
  readonly rules: string | null;
  readonly ran_at: string;
  readonly findings: readonly RunFinding[];
  /** The page's validators, as the site gave them. */
  readonly etag: string | null;
  readonly last_modified: string | null;
}

/** A run to store. */
export interface RunToStore {
  readonly userId: number;
  readonly host: string;
  readonly repo: string | null;
  readonly sha: string | null;
  readonly status: number;
  readonly hash: string;
  /** Fingerprint of the rules the run applied. */
  readonly rules?: string | null;
  readonly findings: readonly RunFinding[];
  readonly etag?: string | null;
  readonly lastModified?: string | null;
  /** How the run started; a deployment when not said. */
  readonly kind?: SuiteRunKind;
  /** How many checks ended each way. */
  readonly counts?: ReportCounts | null;
  /** Every check's outcome as JSON, to open the run as a report. */
  readonly outcomes?: string | null;
}

/** The findings in a stored JSON array (anything unreadable counts as none). */
function findingsIn(text: string): readonly RunFinding[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value)
      ? value.filter((item) => runFindings.isRunFinding(item))
      : [];
  } catch {
    return [];
  }
}

/** Reads and writes the server's runs through one database. */
export class RunHistoryRepository {
  constructor(private readonly db: Database) {}

  /** Store a run, and drop the oldest runs of the host beyond `RUNS_KEPT`. */
  async recordRun(
    run: Readonly<RunToStore>,
    timestamp = new Date().toISOString(),
  ): Promise<void> {
    const inserted = this.db.insert(suiteRuns).values({
      user_id: run.userId,
      host: run.host,
      repo: run.repo,
      sha: run.sha,
      status: run.status,
      hash: run.hash,
      rules: run.rules ?? null,
      ran_at: timestamp,
      findings: JSON.stringify(run.findings),
      etag: run.etag ?? null,
      last_modified: run.lastModified ?? null,
      kind: run.kind ?? 'deployment',
      passed: run.counts?.passed ?? null,
      warned: run.counts?.warned ?? null,
      failed: run.counts?.failed ?? null,
      skipped: run.counts?.skipped ?? null,
      outcomes: run.outcomes ?? null,
    });
    await inserted;
    // Runs are numbered in the order they were made, so the first run beyond
    // the ones kept is found by counting from the newest, and everything up to
    // it goes: one short walk down the index, not every run of the host.
    const [oldest] = await this.db
      .select({ id: suiteRuns.id })
      .from(suiteRuns)
      .where(
        and(eq(suiteRuns.user_id, run.userId), eq(suiteRuns.host, run.host)),
      )
      .orderBy(desc(suiteRuns.id))
      .limit(1)
      .offset(RUNS_KEPT);
    if (oldest) {
      await this.db
        .delete(suiteRuns)
        .where(
          and(
            eq(suiteRuns.user_id, run.userId),
            eq(suiteRuns.host, run.host),
            lte(suiteRuns.id, oldest.id),
          ),
        );
    }
  }

  /** The latest runs of the person's host, newest first. */
  async latestRuns(
    userId: number,
    host: string,
    limit = 2,
  ): Promise<StoredRun[]> {
    // Without the outcomes, which can be large and are not needed to compare runs.
    const rows = await this.db
      .select({
        id: suiteRuns.id,
        host: suiteRuns.host,
        repo: suiteRuns.repo,
        sha: suiteRuns.sha,
        status: suiteRuns.status,
        hash: suiteRuns.hash,
        rules: suiteRuns.rules,
        ran_at: suiteRuns.ran_at,
        findings: suiteRuns.findings,
        etag: suiteRuns.etag,
        last_modified: suiteRuns.last_modified,
      })
      .from(suiteRuns)
      .where(and(eq(suiteRuns.user_id, userId), eq(suiteRuns.host, host)))
      .orderBy(desc(suiteRuns.id))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      host: row.host,
      repo: row.repo,
      sha: row.sha,
      status: row.status,
      hash: row.hash,
      rules: row.rules,
      ran_at: row.ran_at,
      findings: findingsIn(row.findings),
      etag: row.etag,
      last_modified: row.last_modified,
    }));
  }
}
