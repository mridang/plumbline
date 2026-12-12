/**
 * @packageDocumentation
 *
 * What a check found, in the form the rules are applied to: the same shape the
 * suite keeps results in.
 */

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
