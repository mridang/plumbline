/**
 * @packageDocumentation
 *
 * What a scan came to, as far as the reports made of it need to read it. The
 * scans module's own types satisfy these structurally, so reports import
 * nothing from it.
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
