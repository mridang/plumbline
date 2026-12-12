/**
 * @packageDocumentation
 *
 * What the reports module stores and shows: a report with its counts, a run
 * (a report or a server run) with its outcomes, the cursors that page through
 * them, how many of each are kept, and the shape of a report as the API sends
 * it. The outcome types repeat those of the intake module structurally, so this
 * module imports nothing from it.
 */

import type { reports } from './schema';

/** How one check ended. */
export type OutcomeStatus = 'failed' | 'warned' | 'passed' | 'skipped';

/** How serious a finding is. */
export type FindingLevel = 'error' | 'warning' | 'hint' | 'information';

/** A page a finding points to for more on the problem or its fix. */
export interface StoredLink {
  readonly url: string;
  readonly text: string;
}

/** One thing a check found, as stored and sent. */
export interface StoredFinding {
  readonly resource: string;
  readonly message: string;
  readonly level: FindingLevel;
  readonly snippet?: string;
  readonly language?: string;
  readonly line?: number;
  readonly column?: number;
  readonly links?: readonly StoredLink[];
}

/** One check's outcome, as stored. */
export interface StoredOutcome {
  readonly id: string;
  readonly status: OutcomeStatus;
  readonly reason?: string;
  readonly findings: readonly StoredFinding[];
}

/** One check's outcome as the API shows it: the stored outcome plus the check's name. */
export interface OutcomeResource extends StoredOutcome {
  readonly name: string;
}

/** One thing a server run found, as it is stored with the run. */
export interface RunFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** A report row as stored (`outcomes` is still JSON text). */
export type ReportRow = typeof reports.$inferSelect;

/** How many reports of one domain are kept. */
export const KEEP_REPORTS = 20;

/** How many checks ended each way. */
export interface ReportCounts {
  readonly passed: number;
  readonly warned: number;
  readonly failed: number;
  readonly skipped: number;
}

/** A report without its outcomes, for lists. */
export interface ReportSummary extends ReportCounts {
  readonly id: string;
  readonly domain_id: string;
  readonly url: string;
  readonly created_at: string;
}

/** A report with every check's outcome, as it was sent. */
export interface Report extends ReportSummary {
  readonly outcomes: readonly unknown[];
}

/** Where a page of reports starts: after the report made at `created_at` with `id`. */
export interface ReportCursor {
  readonly created_at: string;
  readonly id: string;
}

/** How a run started: a person pressed "Run checks", or the server did. */
export type RunKind = 'manual' | SuiteRunKind;

/** One run in a list. A count is null for an older run that did not keep it. */
export interface RunSummary {
  /** A report's id as it is; a server run's id is `s` and its number. */
  readonly id: string;
  readonly kind: RunKind;
  readonly ran_at: string;
  /** The commit the run was for, when known. */
  readonly sha: string | null;
  readonly passed: number | null;
  readonly warned: number | null;
  readonly failed: number | null;
  readonly skipped: number | null;
  /** Whether the run keeps every check's outcome, so it can be opened. */
  readonly openable: boolean;
}

/** A run with every check's outcome. */
export interface Run extends RunSummary {
  /** The address that was checked. */
  readonly url: string;
  readonly outcomes: readonly unknown[];
}

/** The site a history is for. */
export interface Site {
  readonly domainId: string;
  readonly host: string;
}

/** Where a page of runs starts: after the run made at `ran_at` with `id`. */
export interface RunCursor {
  readonly ran_at: string;
  readonly id: string;
}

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

/** A report with every outcome, as the API shows it. */
export interface ReportResource extends ReportSummary {
  readonly outcomes: readonly OutcomeResource[];
}

/** A run as the API shows it: its outcomes in their sent form. */
export interface RunResource extends Omit<Run, 'outcomes'> {
  readonly outcomes: readonly OutcomeResource[];
}
