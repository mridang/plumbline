/**
 * @packageDocumentation
 *
 * The memory of the issues the app opened on GitHub. For each check of each
 * host of a repository it keeps the issue that tracks it and what became of it
 * (open, closed by the app, closed by a person while the problem is still
 * there, or being opened by a delivery that holds the claim), the
 * short-lived claim that stops two deliveries opening the same issue, the old
 * issues of the kind that covered a whole site, and a history of what was said
 * of each issue that the pages list. It owns `suite_issues`,
 * `suite_check_issues` and `suite_issue_history`, and imports no other module.
 * Writing the issues on GitHub is the publishing module's job.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { issues } = services();
 * const stored = await issues.state.issueOf('acme/site', 'site.test', 'hsts');
 * const listed = await issues.history.issuesOf('acme/site', 'site.test');
 * ```
 */

export { IssuesService } from './service';
export { CLAIM_MS, ISSUES_LISTED } from './model';
export type {
  IssueHistoryState,
  IssueOfCheck,
  IssueRef,
  IssueState,
  StoredIssue,
} from './model';
export type { IssueHistoryRepository, IssueRepository } from './repository';
