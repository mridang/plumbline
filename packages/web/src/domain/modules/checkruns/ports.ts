/**
 * @packageDocumentation
 *
 * What the check-run module needs from outside it: the words of a check run,
 * which say how a run ends and what the check run shows. The composition root
 * satisfies the port with the wording module, so this module imports no other
 * module.
 */

import type { CheckRunOutput, Conclusion, RunReport } from './model';

/** Writes how a check run ends and what it shows. */
export interface CheckRunWords {
  /**
   * How a run ends: failed when it has a problem the change brought, neutral when
   * it has only warnings, and successful otherwise.
   *
   * @param report - the findings and the comparison with the live site
   * @returns the conclusion of the check run
   */
  conclusionOfReport(
    report: Readonly<Pick<RunReport, 'findings' | 'comparison'>>,
  ): Conclusion;
  /**
   * What the check run of a report shows: its title, summary and full text.
   *
   * @param report - the run to describe
   * @returns the output of the check run
   */
  checkRunOutput(report: Readonly<RunReport>): CheckRunOutput;
}
