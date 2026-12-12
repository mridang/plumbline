/**
 * @packageDocumentation
 *
 * What the levels are applied to: how a rule reports, and what a check found,
 * in the same shape the reports keep results in.
 */

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** One thing a check found. */
export interface Finding {
  /** How serious the check thought it was. */
  readonly severity: 'error' | 'warning' | 'hint';
  /** What is wrong, in a sentence. */
  readonly message: string;
}

/** What one check found. */
export interface CheckResult {
  /** The id of the check, as the catalogue and the rules name it. */
  readonly id: string;
  /** Everything the check found. */
  readonly findings: readonly Finding[];
}
