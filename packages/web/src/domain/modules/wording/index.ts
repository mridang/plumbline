/**
 * @packageDocumentation
 *
 * The words of the app on GitHub. It turns what a run found into the title,
 * summary and text of a check run on a preview, the body of the issue that
 * tracks one check of a site, and the comments that follow it (closed,
 * reopened, left closed, back, changed, replaced). The texts are pure
 * functions of the findings and the rules: they are cut to GitHub's limits,
 * clean of anything that could mention a person or break out of a line, and
 * the same wherever they are shown. It owns no table and imports no other
 * module: the catalogue of checks and the judgement of a preview's
 * comparison come in through ports.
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
 * const issue = wording.checkIssueText(input);
 * ```
 */

export { RunReportWriter } from './service';
export {
  MAX_DATA,
  MAX_ISSUE_FINDINGS,
  MAX_LISTED,
  MAX_PROBLEMS,
  MAX_PROBLEM_LENGTH,
  MAX_TEXT,
  SUMMARY_LISTED,
} from './model';
export type {
  CheckIssueInput,
  CloseReason,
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
