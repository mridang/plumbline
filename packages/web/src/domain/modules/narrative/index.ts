/**
 * @packageDocumentation
 *
 * The words of the issue that tracks one check of a site and of the comments
 * that follow it: the title and body an issue opens with, and what is said
 * when it is closed, reopened, left closed, deferred, changed, replaced or
 * back. The texts are the same wherever they are posted and easy to read in a
 * test.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { narrative } = services();
 * const issue = narrative.checkIssueText(input);
 * const comment = narrative.closingComment(reason, where);
 * ```
 */

export { IssueText } from './service';
export { MAX_ISSUE_FINDINGS } from './model';
export type { CheckIssueInput, CheckIssueText, CloseReason } from './model';
export type { CheckLookup, IssueCheck, TextRules } from './ports';
