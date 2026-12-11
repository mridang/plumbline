/**
 * @packageDocumentation
 *
 * What a scan came to, as far as the reports made of it need to read it. The
 * scans module's own types satisfy these structurally, so reports import
 * nothing from it.
 */

/** One check's outcome, as much of it as a run is built from. */
export interface ScannedOutcome {
  readonly id: string;
  readonly status: 'passed' | 'warned' | 'failed' | 'skipped';
  readonly findings: readonly {
    readonly level: 'error' | 'warning' | 'hint' | 'information';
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
