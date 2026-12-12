/**
 * @packageDocumentation
 *
 * What the app tells people on GitHub about a run: the summary of a check run
 * on a pull request's preview, and the text of the issue that tracks a site's
 * problems. These are pure functions of the findings, so they are the same
 * wherever they are shown and easy to read in a test. The writing is split by
 * what is written (`report-text.ts`, `check-run-text.ts`, `issue-text.ts`);
 * this class gives it one face.
 */

import { CheckRunText } from './check-run-text';
import { IssueText } from './issue-text';
import { ReportText } from './report-text';
import type { CheckLookup, ComparisonJudge } from './ports';

export {
  MAX_DATA,
  MAX_ISSUE_FINDINGS,
  MAX_LISTED,
  MAX_PROBLEMS,
  MAX_PROBLEM_LENGTH,
  MAX_TEXT,
  SUMMARY_LISTED,
} from './report-model';
export type {
  CheckIssueInput,
  CloseReason,
  Conclusion,
  Counts,
  RunReport,
} from './report-model';

/** Writes the texts GitHub is given for a run: check runs, issues and the comments on them. */
export class RunReportWriter {
  readonly #text: ReportText;
  readonly #checkRun: CheckRunText;
  readonly #issue: IssueText;

  /**
   * Make the writer.
   *
   * @param baseline - how a preview compared with its live site ends
   * @param checks - the checks the texts name
   */
  public constructor(baseline: ComparisonJudge, checks: CheckLookup) {
    this.#text = new ReportText();
    this.#checkRun = new CheckRunText(baseline, checks, this.#text);
    this.#issue = new IssueText(checks, this.#text);
  }

  /** See {@link ReportText.safeText}. */
  public safeText(
    ...args: Parameters<ReportText['safeText']>
  ): ReturnType<ReportText['safeText']> {
    return this.#text.safeText(...args);
  }

  /** See {@link ReportText.withinLimit}. */
  public withinLimit(
    ...args: Parameters<ReportText['withinLimit']>
  ): ReturnType<ReportText['withinLimit']> {
    return this.#text.withinLimit(...args);
  }

  /** See {@link ReportText.countsOf}. */
  public countsOf(
    ...args: Parameters<ReportText['countsOf']>
  ): ReturnType<ReportText['countsOf']> {
    return this.#text.countsOf(...args);
  }

  /** See {@link ReportText.amount}. */
  public amount(
    ...args: Parameters<ReportText['amount']>
  ): ReturnType<ReportText['amount']> {
    return this.#text.amount(...args);
  }

  /** See {@link ReportText.conclusionOf}. */
  public conclusionOf(
    ...args: Parameters<ReportText['conclusionOf']>
  ): ReturnType<ReportText['conclusionOf']> {
    return this.#text.conclusionOf(...args);
  }

  /** See {@link ReportText.reportedFindings}. */
  public reportedFindings(
    ...args: Parameters<ReportText['reportedFindings']>
  ): ReturnType<ReportText['reportedFindings']> {
    return this.#text.reportedFindings(...args);
  }

  /** See {@link ReportText.worrying}. */
  public worrying(
    ...args: Parameters<ReportText['worrying']>
  ): ReturnType<ReportText['worrying']> {
    return this.#text.worrying(...args);
  }

  /** See {@link ReportText.rulesNote}. */
  public rulesNote(
    ...args: Parameters<ReportText['rulesNote']>
  ): ReturnType<ReportText['rulesNote']> {
    return this.#text.rulesNote(...args);
  }

  /** See {@link CheckRunText.breakdown}. */
  public breakdown(
    ...args: Parameters<CheckRunText['breakdown']>
  ): ReturnType<CheckRunText['breakdown']> {
    return this.#checkRun.breakdown(...args);
  }

  /** See {@link CheckRunText.conclusionOfReport}. */
  public conclusionOfReport(
    ...args: Parameters<CheckRunText['conclusionOfReport']>
  ): ReturnType<CheckRunText['conclusionOfReport']> {
    return this.#checkRun.conclusionOfReport(...args);
  }

  /** See {@link CheckRunText.dataBlock}. */
  public dataBlock(
    ...args: Parameters<CheckRunText['dataBlock']>
  ): ReturnType<CheckRunText['dataBlock']> {
    return this.#checkRun.dataBlock(...args);
  }

  /** See {@link CheckRunText.comparedTitle}. */
  public comparedTitle(
    ...args: Parameters<CheckRunText['comparedTitle']>
  ): ReturnType<CheckRunText['comparedTitle']> {
    return this.#checkRun.comparedTitle(...args);
  }

  /** See {@link CheckRunText.comparedSummary}. */
  public comparedSummary(
    ...args: Parameters<CheckRunText['comparedSummary']>
  ): ReturnType<CheckRunText['comparedSummary']> {
    return this.#checkRun.comparedSummary(...args);
  }

  /** See {@link CheckRunText.checkRunOutput}. */
  public checkRunOutput(
    ...args: Parameters<CheckRunText['checkRunOutput']>
  ): ReturnType<CheckRunText['checkRunOutput']> {
    return this.#checkRun.checkRunOutput(...args);
  }

  /** See {@link IssueText.issueMarker}. */
  public issueMarker(
    ...args: Parameters<IssueText['issueMarker']>
  ): ReturnType<IssueText['issueMarker']> {
    return this.#issue.issueMarker(...args);
  }

  /** See {@link IssueText.offSnippet}. */
  public offSnippet(
    ...args: Parameters<IssueText['offSnippet']>
  ): ReturnType<IssueText['offSnippet']> {
    return this.#issue.offSnippet(...args);
  }

  /** See {@link IssueText.rulesLink}. */
  public rulesLink(
    ...args: Parameters<IssueText['rulesLink']>
  ): ReturnType<IssueText['rulesLink']> {
    return this.#issue.rulesLink(...args);
  }

  /** See {@link IssueText.checkIssueText}. */
  public checkIssueText(
    ...args: Parameters<IssueText['checkIssueText']>
  ): ReturnType<IssueText['checkIssueText']> {
    return this.#issue.checkIssueText(...args);
  }

  /** See {@link IssueText.closingComment}. */
  public closingComment(
    ...args: Parameters<IssueText['closingComment']>
  ): ReturnType<IssueText['closingComment']> {
    return this.#issue.closingComment(...args);
  }

  /** See {@link IssueText.reopenedComment}. */
  public reopenedComment(
    ...args: Parameters<IssueText['reopenedComment']>
  ): ReturnType<IssueText['reopenedComment']> {
    return this.#issue.reopenedComment(...args);
  }

  /** See {@link IssueText.leftClosedComment}. */
  public leftClosedComment(
    ...args: Parameters<IssueText['leftClosedComment']>
  ): ReturnType<IssueText['leftClosedComment']> {
    return this.#issue.leftClosedComment(...args);
  }

  /** See {@link IssueText.deferredComment}. */
  public deferredComment(
    ...args: Parameters<IssueText['deferredComment']>
  ): ReturnType<IssueText['deferredComment']> {
    return this.#issue.deferredComment(...args);
  }

  /** See {@link IssueText.backComment}. */
  public backComment(
    ...args: Parameters<IssueText['backComment']>
  ): ReturnType<IssueText['backComment']> {
    return this.#issue.backComment(...args);
  }

  /** See {@link IssueText.changedComment}. */
  public changedComment(
    ...args: Parameters<IssueText['changedComment']>
  ): ReturnType<IssueText['changedComment']> {
    return this.#issue.changedComment(...args);
  }

  /** See {@link IssueText.replacedComment}. */
  public replacedComment(
    ...args: Parameters<IssueText['replacedComment']>
  ): ReturnType<IssueText['replacedComment']> {
    return this.#issue.replacedComment(...args);
  }
}
