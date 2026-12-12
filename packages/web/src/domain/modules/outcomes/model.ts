/**
 * @packageDocumentation
 *
 * What a scan came to and the run made of it: each check's outcome as the
 * scanner sent it, what the checks that ran found, and the run that is stored
 * and reported. The scans module's own types satisfy the scan types
 * structurally, so this module imports nothing from it.
 */

/** How a check ended. */
export type OutcomeStatus = 'passed' | 'warned' | 'failed' | 'skipped';

/** How serious a finding is. */
export type FindingLevel = 'error' | 'warning' | 'hint' | 'information';

/** One check's outcome, as much of it as a run is built from. */
export interface ScannedOutcome {
  readonly id: string;
  readonly status: OutcomeStatus;
  readonly findings: readonly {
    readonly level: FindingLevel;
    readonly message: string;
  }[];
}

/** What a scan came to. */
export interface ScannedResult {
  /** The address the page was finally served from, after redirects. */
  readonly finalUrl: string;
  /** The page's HTTP status. */
  readonly status: number;
  readonly outcomes: readonly ScannedOutcome[];
  /** The same outcomes as the scanner sent them, with every field. */
  readonly raw: readonly unknown[];
}

/** One thing a check found. */
export interface Finding {
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** What one check found. */
export interface CheckResult {
  /** The id of the check, as the catalogue and the rules name it. */
  readonly id: string;
  readonly findings: readonly Finding[];
}

/** How many checks of a run ended each way. */
export interface RunCounts {
  readonly passed: number;
  readonly warned: number;
  readonly failed: number;
  readonly skipped: number;
}

/** The largest outcomes JSON kept with a run; a bigger one is left out. */
export const MAX_KEPT_OUTCOMES_BYTES = 900_000;

/** The outcome of one run. */
export interface SuiteRun {
  /** The address the page was finally served from. */
  readonly url: string;
  readonly status: number;
  /** SHA-256 of what the run found, to tell whether the next run found the same. */
  readonly hash: string;
  /** What the checks that ran found. */
  readonly checks: readonly CheckResult[];
  /** The ids of the checks that could not run, whose previous findings still stand. */
  readonly skipped: readonly string[];
  /** How many checks ended each way. */
  readonly counts?: RunCounts;
  /** Every check's outcome as JSON, to open the run as a report; null when too large or unreadable. */
  readonly outcomes?: string | null;
  /** Each check's id and how it ended, so the figures can be worked out again for fewer checks. */
  readonly statuses?: readonly CheckStatus[];
}

/** How one check ended. */
export interface CheckStatus {
  readonly id: string;
  readonly status: ScannedResult['outcomes'][number]['status'];
}
