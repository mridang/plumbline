/**
 * @packageDocumentation
 *
 * Putting a site's run on GitHub. For a site it brings each check's issue in line
 * with what the check found, through the closing and tracking modules, and it
 * writes the budget of new issues and the summary of a run's findings. A run
 * opens at most a fixed number of new issues across a repository, the rest wait
 * for the next run, and writes are paced so a burst is not taken for abuse. A
 * throttled GitHub stops the rest of the run. Check runs on previews are the
 * checkruns module. It owns no table and imports no other module: the store of
 * the issues, the words, the catalogue of checks, and the closing, tracking,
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
 * await publishing.closeUndeployed(api, { repo, hosts, sha, source });
 * ```
 */

export { SuitePublisher } from './service';
export { IssueOrigin, IssueSignature } from './model';
export {
  ISSUE_LABEL,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  WRITE_PAUSE_MS,
} from './model';
export type {
  CloseReason,
  Comparison,
  IssueAction,
  IssueBudget,
  IssueLevel,
  Level,
  RunReport,
  SiteReport,
  StoredFinding,
} from './model';
export type { CheckLookup, IssueCheck, IssueStore, IssueWords } from './ports';
