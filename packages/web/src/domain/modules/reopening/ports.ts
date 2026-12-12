/**
 * @packageDocumentation
 *
 * What the reopening module needs from outside it: the store that keeps the
 * issue's record, the words of the comments that say an issue was reopened or
 * left closed, and the call that comments on an issue. The composition root
 * satisfies each port with an object built from another module's service, so
 * this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type { StoredIssue } from './model';

/** The store of the issues the reopening keeps up to date. */
export interface ReopenStore {
  /**
   * Keeps an issue's record after it was reopened or left closed.
   *
   * @param repo - the repository
   * @param host - the host the issue is about
   * @param check - the check the issue is about
   * @param issue - the record to keep
   */
  saveIssue(
    repo: string,
    host: string,
    check: string,
    issue: StoredIssue,
  ): Promise<void>;
}

/** The words of the comments that say an issue was reopened or left closed. */
export interface ReopenWords {
  /**
   * The comment on an issue the app leaves closed for good.
   *
   * @param check - the check the issue is about
   * @returns the comment text
   */
  leftClosedComment(check: string): string;
  /**
   * The comment on an issue the app reopened.
   *
   * @param check - the check the issue is about
   * @param host - the host the issue is about
   * @returns the comment text
   */
  reopenedComment(check: string, host: string): string;
}

/** Comments on an issue, without letting a failure undo the change it describes. */
export interface ReopenErrors {
  /**
   * Comments on an issue; a failure to comment does not undo the reopening.
   *
   * @param api - the installation's client
   * @param repo - the repository
   * @param number - the issue's number
   * @param text - the comment to add
   */
  say(
    api: GitHubClient,
    repo: string,
    number: number,
    text: string,
  ): Promise<void>;
}
