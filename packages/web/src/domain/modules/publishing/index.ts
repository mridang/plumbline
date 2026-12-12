/**
 * @packageDocumentation
 *
 * Putting a run on GitHub. For a site it keeps one issue for each check that
 * finds a problem: it opens the issue, updates it when the problem changes,
 * comments when it is back, closes it when the problem is gone, the check is
 * turned off or the repository no longer deploys the site, and reopens it
 * (a few times) when a person closes it while the problem is still there. A
 * run opens at most a fixed number of new issues across a repository, the
 * rest wait for the next run, and writes are paced so a burst is not taken
 * for abuse. For a preview it leaves a finished check run on the commit. A
 * throttled GitHub stops the rest of the run, and an issue that is gone is
 * forgotten. It owns no table and imports no other module: the store of the
 * issues, the words of an issue and the catalogue of checks come in through
 * ports.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { publishing } = services();
 * const actions = await publishing.syncIssues(api, siteReport);
 * await publishing.publishCheckRun(api, previewReport);
 * ```
 */

export { SuitePublisher } from './service';
export {
  CHECK_NAME,
  ISSUE_LABEL,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  WRITE_PAUSE_MS,
} from './model';
export type {
  CheckIssueInput,
  CheckIssueText,
  CheckRunOutput,
  CloseReason,
  Comparison,
  Conclusion,
  IssueAction,
  IssueBudget,
  IssueLevel,
  Level,
  PreviewReport,
  RunReport,
  SiteReport,
  StoredFinding,
} from './model';
export type {
  CheckLookup,
  IssueCheck,
  IssueOfCheck,
  IssueStore,
  IssueWords,
} from './ports';
