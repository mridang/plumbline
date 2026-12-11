/**
 * @packageDocumentation
 *
 * The issues module: the GitHub issue the app keeps for each check that finds
 * a problem on a site, the check run it leaves on a preview, and the events it
 * sends to the repository's workflows. It owns `suite_issues`,
 * `suite_check_issues` and `suite_issue_history`, writes the words of every
 * issue, comment and check run, follows what people do to the issues, and
 * closes the issues of a repository that is turned off. It imports no other
 * module: the catalogue of checks, how a preview compares with its live site,
 * which repositories are off and GitHub as the app come in through ports.
 *
 * @example
 * ```ts
 * const issues = new IssuesService(db, { checks, comparisons, disabled, github, background });
 * const actions = await issues.publisher.syncIssues(api, report);
 * const history = await issues.history.issuesOf('acme/site', 'site.test');
 * ```
 */

export { IssuesService } from './service';
export { CLAIM_MS, IssueRepository } from './state';
export type { IssueOfCheck, IssueState, StoredIssue } from './state';
export type { IssueRef } from './history';
export { IssueHistoryRepository } from './history';
export { RunReportWriter } from './report-writer';
export type {
  CheckIssueInput,
  CloseReason,
  Conclusion,
  RunReport,
} from './report-writer';
export {
  CHECK_NAME,
  ISSUE_LABEL,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  SuitePublisher,
  WRITE_PAUSE_MS,
} from './publisher';
export type {
  IssueAction,
  IssueBudget,
  PreviewReport,
  SiteReport,
} from './publisher';
export { RunDispatcher } from './dispatcher';
export type { DispatchRun } from './dispatcher';
export { IssueEventHandler } from './events';
export { RepoPauser } from './pauser';
export type { PauseDeps } from './pauser';
export type {
  Comparison,
  Environment,
  IssueDelivery,
  IssueLevel,
  Level,
  StoredFinding,
} from './model';
export type {
  CheckLookup,
  ComparisonJudge,
  DisabledRepositories,
  GithubAccess,
  IssueCheck,
  IssuesPorts,
} from './ports';
