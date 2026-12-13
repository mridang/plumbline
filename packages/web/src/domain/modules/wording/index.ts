/**
 * @packageDocumentation
 *
 * The words of a check run: the summary and text GitHub is given for a
 * preview's run, the data a tool can read, and the cleaning and counting of
 * text they are made of. The issue texts are in the narrative module.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { wording } = services();
 * const output = wording.checkRunOutput(report);
 * ```
 */

export { CheckRunText } from './service';
export { ReportText } from './model';
export {
  MAX_DATA,
  MAX_LISTED,
  MAX_PROBLEMS,
  MAX_PROBLEM_LENGTH,
  MAX_TEXT,
  SUMMARY_LISTED,
} from './model';
export type {
  CheckRunOutput,
  Comparison,
  Conclusion,
  Counts,
  Environment,
  IssueLevel,
  Level,
  RunReport,
  StoredFinding,
} from './model';
export type { CheckLookup, ComparisonJudge, IssueCheck } from './ports';
