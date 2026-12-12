/**
 * @packageDocumentation
 *
 * What a preview report is made of: how long it is kept, the finding as it is
 * stored and the report as it is read back.
 */

/** How long a report is kept, in days. */
export const KEEP_DAYS = 30;

/** One thing a preview's check found. */
export interface PreviewFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** A stored report. */
export interface PreviewReportRow {
  readonly id: string;
  readonly repo: string;
  readonly sha: string;
  readonly url: string;
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
  readonly findings: readonly PreviewFinding[];
  readonly created_at: string;
}
