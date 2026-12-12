/**
 * @packageDocumentation
 *
 * Putting a run on GitHub. For a site it brings each check's issue in line with
 * what the check found, through the closing and tracking modules, and it reports
 * the run as a check run for a preview: it writes the check run, the summary of
 * a run's findings and the budget of new issues. A run opens at most a fixed
 * number of new issues across a repository, the rest wait for the next run, and
 * writes are paced so a burst is not taken for abuse. A throttled GitHub stops
 * the rest of the run. It owns no table and imports no other module: the store
 * of the issues, the words, the catalogue of checks, and the closing, tracking,
 * GitHub error and fingerprint parts come in through ports.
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
export { IssueOrigin, IssueSignature } from './model';
export {
  CHECK_NAME,
  ISSUE_LABEL,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  WRITE_PAUSE_MS,
} from './model';
export type {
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
export type { CheckLookup, IssueCheck, IssueStore, IssueWords } from './ports';
