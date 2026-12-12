/**
 * @packageDocumentation
 *
 * What the dispatching module needs from outside it: the counting and the
 * wording of a run's findings. The composition root satisfies the port with
 * an object built from another module's service, so this module imports no
 * other module.
 */

import type { Conclusion, Counts, StoredFinding } from './model';

/** Counts and words the findings of a run. */
export interface DispatchWords {
  /**
   * How many findings of each severity there are.
   *
   * @param findings - the findings
   * @returns the counts
   */
  countsOf(findings: readonly StoredFinding[]): Counts;
  /**
   * How a run with these findings ends.
   *
   * @param findings - the findings
   * @returns the conclusion
   */
  conclusionOf(findings: readonly StoredFinding[]): Conclusion;
  /**
   * Text from a person's file, made safe to show on GitHub.
   *
   * @param text - the text
   * @returns the safe text
   */
  safeText(text: string): string;
}
