/**
 * @packageDocumentation
 *
 * The queries of the reports and runs: the reports a person's browser made,
 * the runs the server made (kept per host, the newest {@link RUNS_KEPT}), and
 * the two together as one list of runs, newest first. Every query reads only
 * the columns it shows and runs on an index of its table, and a page is read
 * with a keyset cursor rather than an offset.
 */

import { and, desc, eq, lt, lte, or, sql } from 'drizzle-orm';

import { reports, suiteRuns } from './schema';
import { KEEP_REPORTS, RUNS_KEPT } from './model';
import type {
  Report,
  ReportCounts,
  ReportCursor,
  ReportRow,
  ReportSummary,
  Run,
  RunCursor,
  RunFinding,
  RunSummary,
  RunToStore,
  Site,
  StoredRun,
  SuiteRunKind,
} from './model';
import type { Database } from '@/lib/cloudflare';

/**
 * Whether a value read back from storage is a finding as it was stored.
 *
 * @param value - the value
 * @returns whether it is a finding
 */
function isRunFinding(value: unknown): value is RunFinding {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const hasId = 'id' in value && typeof value.id === 'string';
  const hasMessage = 'message' in value && typeof value.message === 'string';
  const hasSeverity =
    'severity' in value &&
    typeof value.severity === 'string' &&
    ['error', 'warning', 'hint'].includes(value.severity);
  return hasId && hasMessage && hasSeverity;
}

/** The summary of a row. */
function summaryOf(
  row: Readonly<Omit<ReportRow, 'outcomes' | 'sha'>>,
): ReportSummary {
  return {
    id: row.id,
    domain_id: row.domain_id,
    url: row.url,
    passed: row.passed,
    warned: row.warned,
    failed: row.failed,
    skipped: row.skipped,
    created_at: row.created_at,
  };
}

/** The outcomes in a row (anything unreadable counts as none). */
function outcomesOf(text: string): readonly unknown[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** The columns a list reads: everything but the outcomes, which can be large. */
const SUMMARY_COLUMNS = {
  id: reports.id,
  domain_id: reports.domain_id,
  user_id: reports.user_id,
  url: reports.url,
  passed: reports.passed,
  warned: reports.warned,
  failed: reports.failed,
  skipped: reports.skipped,
  created_at: reports.created_at,
};

/** Reads and writes reports rows through one database. */
export class ReportRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the rows are read from and written to
   */
  constructor(private readonly db: Database) {}

  /**
   * Save a report of one of the person's domains, then drop the domain's reports
   * beyond the newest {@link KEEP_REPORTS}.
   */
  async saveReport(
    userId: number,
    domainId: string,
    input: Readonly<
      ReportCounts & { url: string; outcomes: readonly unknown[] }
    > /** The commit the repository was last known to be at, when known. */,
    sha: string | null = null,
  ): Promise<Report> {
    const row = {
      id: crypto.randomUUID(),
      domain_id: domainId,
      user_id: userId,
      url: input.url,
      passed: input.passed,
      warned: input.warned,
      failed: input.failed,
      skipped: input.skipped,
      outcomes: JSON.stringify(input.outcomes),
      created_at: new Date().toISOString(),
      sha,
    };
    const inserted = this.db.insert(reports).values(row);
    await inserted;
    const [oldestKept] = await this.db
      .select({ id: reports.id, created_at: reports.created_at })
      .from(reports)
      .where(eq(reports.domain_id, domainId))
      .orderBy(desc(reports.created_at), desc(reports.id))
      .limit(1)
      .offset(KEEP_REPORTS - 1);
    if (oldestKept) {
      await this.db
        .delete(reports)
        .where(
          and(
            eq(reports.domain_id, domainId),
            or(
              lt(reports.created_at, oldestKept.created_at),
              and(
                eq(reports.created_at, oldestKept.created_at),
                lt(reports.id, oldestKept.id),
              ),
            ),
          ),
        );
    }
    return { ...summaryOf(row), outcomes: input.outcomes };
  }

  /** A page of the domain's reports, newest first, starting after `after`. */
  async listReports(
    userId: number,
    domainId: string,
    limit: number,
    after?: Readonly<ReportCursor>,
  ): Promise<ReportSummary[]> {
    const scope = and(
      eq(reports.user_id, userId),
      eq(reports.domain_id, domainId),
    );
    const rows = await this.db
      .select(SUMMARY_COLUMNS)
      .from(reports)
      .where(
        after
          ? and(
              scope,
              or(
                lt(reports.created_at, after.created_at),
                and(
                  eq(reports.created_at, after.created_at),
                  lt(reports.id, after.id),
                ),
              ),
            )
          : scope,
      )
      .orderBy(desc(reports.created_at), desc(reports.id))
      .limit(limit);
    return rows.map((row) => summaryOf(row));
  }

  /** The domain's newest report with its outcomes, or undefined when it has none. */
  async latestReport(
    userId: number,
    domainId: string,
  ): Promise<Report | undefined> {
    const [row] = await this.db
      .select()
      .from(reports)
      .where(and(eq(reports.user_id, userId), eq(reports.domain_id, domainId)))
      .orderBy(desc(reports.created_at), desc(reports.id))
      .limit(1);
    return row
      ? { ...summaryOf(row), outcomes: outcomesOf(row.outcomes) }
      : undefined;
  }

  /** One report of the domain with its outcomes, or undefined. */
  async getReport(
    userId: number,
    domainId: string,
    id: string,
  ): Promise<Report | undefined> {
    const [row] = await this.db
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.user_id, userId),
          eq(reports.domain_id, domainId),
          eq(reports.id, id),
        ),
      )
      .limit(1);
    return row
      ? { ...summaryOf(row), outcomes: outcomesOf(row.outcomes) }
      : undefined;
  }

  /** Remove every report of a domain (when the domain itself goes). */
  async deleteReportsOf(userId: number, domainId: string): Promise<void> {
    await this.db
      .delete(reports)
      .where(and(eq(reports.user_id, userId), eq(reports.domain_id, domainId)));
  }
}

/** The listed id of a server run: `s` and a number with no leading zero. */
const SUITE_RUN_ID = /^s[1-9]\d{0,15}$/u;

/** The outcomes in stored JSON (anything unreadable counts as none). */
function outcomesIn(text: string | null): readonly unknown[] {
  if (text === null) {
    return [];
  }
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** The kind a stored value stands for; one this code does not know reads as a deployment. */
function kindOf(value: string): SuiteRunKind {
  return value === 'scheduled' || value === 'config' ? value : 'deployment';
}

/** A list is in the order newest first, ties broken by id, descending. */
function newestFirst(a: RunSummary, b: RunSummary): number {
  if (a.ran_at !== b.ran_at) {
    // eslint-disable-next-line sonarjs/strings-comparison -- code-unit order on purpose: it must match the database ordering of ISO timestamps and ids; localeCompare and Intl.Collator order case and punctuation differently, and `<` is the only code-unit comparison in the standard library
    return a.ran_at < b.ran_at ? 1 : -1;
  }
  // eslint-disable-next-line sonarjs/strings-comparison -- code-unit order on purpose: it must match the database ordering of ISO timestamps and ids; localeCompare and Intl.Collator order case and punctuation differently, and `<` is the only code-unit comparison in the standard library
  if (a.id < b.id) {
    return 1;
  }
  // eslint-disable-next-line sonarjs/strings-comparison -- code-unit order on purpose: it must match the database ordering of ISO timestamps and ids; localeCompare and Intl.Collator order case and punctuation differently, and `<` is the only code-unit comparison in the standard library
  if (a.id > b.id) {
    return -1;
  }
  return 0;
}

/** How many of `outcomes` ended with each status, for a run that did not keep its counts. */
function countedIn(outcomes: readonly unknown[], status: string): number {
  return outcomes.filter(
    (outcome) =>
      typeof outcome === 'object' &&
      outcome !== null &&
      'status' in outcome &&
      outcome.status === status,
  ).length;
}

/** Reads and writes runs rows through one database. */
export class RunRepository {
  readonly #records = new RunRecords();
  /**
   * Make the repository.
   *
   * @param db - the database the rows are read from and written to
   */
  constructor(private readonly db: Database) {}

  /**
   * A page of the site's runs, newest first, starting after `after`: manual and
   * server runs together. Each source is asked for one page through its own
   * index and the two are merged, so no more than two pages are ever read. Two
   * runs made in the same millisecond by different sources are not told apart by
   * the cursor; the second source's is the one that may be skipped.
   */
  async listRuns(
    userId: number,
    site: Readonly<Site>,
    limit: number,
    after?: Readonly<RunCursor>,
  ): Promise<RunSummary[]> {
    const manualScope = and(
      eq(reports.user_id, userId),
      eq(reports.domain_id, site.domainId),
    );
    const serverScope = and(
      eq(suiteRuns.user_id, userId),
      eq(suiteRuns.host, site.host),
    );
    const afterNumber = after
      ? this.#records.suiteRunNumber(after.id)
      : undefined;
    const manualPast = (cursor: Readonly<RunCursor>) => {
      if (afterNumber !== undefined) {
        return lt(reports.created_at, cursor.ran_at);
      }
      return or(
        lt(reports.created_at, cursor.ran_at),
        and(eq(reports.created_at, cursor.ran_at), lt(reports.id, cursor.id)),
      );
    };
    const serverPast = (cursor: Readonly<RunCursor>) => {
      if (afterNumber === undefined) {
        return lt(suiteRuns.ran_at, cursor.ran_at);
      }
      return or(
        lt(suiteRuns.ran_at, cursor.ran_at),
        and(eq(suiteRuns.ran_at, cursor.ran_at), lt(suiteRuns.id, afterNumber)),
      );
    };
    const manual = await this.db
      .select({
        id: reports.id,
        ran_at: reports.created_at,
        sha: reports.sha,
        passed: reports.passed,
        warned: reports.warned,
        failed: reports.failed,
        skipped: reports.skipped,
      })
      .from(reports)
      .where(after ? and(manualScope, manualPast(after)) : manualScope)
      .orderBy(desc(reports.created_at), desc(reports.id))
      .limit(limit);
    const server = await this.db
      .select({
        id: suiteRuns.id,
        kind: suiteRuns.kind,
        ran_at: suiteRuns.ran_at,
        sha: suiteRuns.sha,
        passed: suiteRuns.passed,
        warned: suiteRuns.warned,
        failed: suiteRuns.failed,
        skipped: suiteRuns.skipped,
        openable: sql<number>`${suiteRuns.outcomes} IS NOT NULL`,
      })
      .from(suiteRuns)
      .where(after ? and(serverScope, serverPast(after)) : serverScope)
      .orderBy(desc(suiteRuns.ran_at), desc(suiteRuns.id))
      .limit(limit);
    const runs: RunSummary[] = [
      ...manual.map((row): RunSummary => ({
        id: row.id,
        kind: 'manual',
        ran_at: row.ran_at,
        sha: row.sha,
        passed: row.passed,
        warned: row.warned,
        failed: row.failed,
        skipped: row.skipped,
        openable: true,
      })),
      ...server.map((row): RunSummary => ({
        id: this.#records.suiteRunId(row.id),
        kind: kindOf(row.kind),
        ran_at: row.ran_at,
        sha: row.sha,
        passed: row.passed,
        warned: row.warned,
        failed: row.failed,
        skipped: row.skipped,
        openable: Boolean(row.openable),
      })),
    ];
    return runs.toSorted(newestFirst).slice(0, limit);
  }

  /** One run of the site with every check's outcome, or undefined when there is none (or it kept no outcomes). */
  async getRun(
    userId: number,
    site: Readonly<Site>,
    id: string,
  ): Promise<Run | undefined> {
    const number = this.#records.suiteRunNumber(id);
    if (number === undefined) {
      const [row] = await this.db
        .select()
        .from(reports)
        .where(
          and(
            eq(reports.user_id, userId),
            eq(reports.domain_id, site.domainId),
            eq(reports.id, id),
          ),
        )
        .limit(1);
      return row
        ? {
            id: row.id,
            kind: 'manual',
            ran_at: row.created_at,
            sha: row.sha,
            passed: row.passed,
            warned: row.warned,
            failed: row.failed,
            skipped: row.skipped,
            openable: true,
            url: row.url,
            outcomes: outcomesIn(row.outcomes),
          }
        : undefined;
    }
    const [row] = await this.db
      .select()
      .from(suiteRuns)
      .where(
        and(
          eq(suiteRuns.user_id, userId),
          eq(suiteRuns.host, site.host),
          eq(suiteRuns.id, number),
        ),
      )
      .limit(1);
    return row && row.outcomes !== null
      ? {
          id: this.#records.suiteRunId(row.id),
          kind: kindOf(row.kind),
          ran_at: row.ran_at,
          sha: row.sha,
          passed: row.passed,
          warned: row.warned,
          failed: row.failed,
          skipped: row.skipped,
          openable: true,
          url: `https://${row.host}/`,
          outcomes: outcomesIn(row.outcomes),
        }
      : undefined;
  }

  /** When the person last ran the site's checks by hand, or undefined if they never have. */
  async lastManualRunAt(
    userId: number,
    domainId: string,
  ): Promise<string | undefined> {
    const [row] = await this.db
      .select({ created_at: reports.created_at })
      .from(reports)
      .where(and(eq(reports.user_id, userId), eq(reports.domain_id, domainId)))
      .orderBy(desc(reports.created_at), desc(reports.id))
      .limit(1);
    return row?.created_at;
  }
}

/** Turns run rows into ids and reports. */
export class RunRecords {
  /** The id a server run is listed under. */
  public suiteRunId(id: number): string {
    return `s${id}`;
  }

  /** The number in a server run's listed id, or undefined when it is not one. */
  public suiteRunNumber(id: string): number | undefined {
    return SUITE_RUN_ID.test(id) ? Number(id.slice(1)) : undefined;
  }

  /**
   * A run as a report, so it can be drawn like a saved one. A count the run did
   * not keep is counted from its outcomes.
   */
  public runAsReport(run: Readonly<Run>, domainId: string): Report {
    return {
      id: run.id,
      domain_id: domainId,
      url: run.url,
      passed: run.passed ?? countedIn(run.outcomes, 'passed'),
      warned: run.warned ?? countedIn(run.outcomes, 'warned'),
      failed: run.failed ?? countedIn(run.outcomes, 'failed'),
      skipped: run.skipped ?? countedIn(run.outcomes, 'skipped'),
      created_at: run.ran_at,
      outcomes: run.outcomes,
    };
  }
}

/** The findings in a stored JSON array (anything unreadable counts as none). */
function findingsIn(text: string): readonly RunFinding[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value)
      ? value.filter((item) => isRunFinding(item))
      : [];
  } catch {
    return [];
  }
}

/** Reads and writes the server's runs through one database. */
export class RunHistoryRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the rows are read from and written to
   */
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
