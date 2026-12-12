/**
 * @packageDocumentation
 *
 * Reopening an issue a person closed while its problem is still there. The
 * issue is reopened with a note, a few times at most; once the limit is reached
 * it is left closed and marked dismissed, and that is said on it. The module
 * owns no table: the store of the issues, the words of the comments and the
 * place to comment come in through ports.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { IssueReopener } from '@/domain/modules/reopening';
 *
 * const reopener = new IssueReopener(store, words, errors);
 * await reopener.reopenIssue(api, { repo, host, check, issue });
 * ```
 */

export { IssueReopener } from './service';
