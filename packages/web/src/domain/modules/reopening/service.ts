/**
 * @packageDocumentation
 *
 * Reopening an issue a person closed while its problem is still there. The
 * issue is reopened with a comment that says so, and counted, up to a limit.
 * Once the limit is reached the issue is left closed and marked dismissed, and
 * a comment says that too, so nobody is left wondering why the app went quiet.
 *
 * @example
 * ```ts
 * const reopener = new IssueReopener(store, words, errors);
 * const reopened = await reopener.reopenIssue(api, { repo, host, check, issue });
 * ```
 */

import { MAX_REOPENS } from './model';
import type { GitHubClient } from '@/lib/github';
import type { ReopenInput } from './model';
import type { ReopenErrors, ReopenStore, ReopenWords } from './ports';

/** Reopens the issues a person closed, and says so on them. */
export class IssueReopener {
  readonly #suite: ReopenStore;
  readonly #report: ReopenWords;
  readonly #errors: ReopenErrors;

  /**
   * Make the reopener.
   *
   * @param suite - the store of the issues
   * @param report - the words of the comments
   * @param errors - the place to comment on an issue
   */
  public constructor(
    suite: ReopenStore,
    report: ReopenWords,
    errors: ReopenErrors,
  ) {
    this.#suite = suite;
    this.#report = report;
    this.#errors = errors;
  }

  /**
   * Reopens, with a comment, the issue a person closed while its problem is still
   * there. Once the issue has been reopened {@link MAX_REOPENS} times it is left
   * closed and marked dismissed, and that is said on it.
   *
   * @param api - the installation's client
   * @param input - the issue and where it is
   * @returns true when the issue was reopened, false when the limit is reached
   */
  public async reopenIssue(
    api: GitHubClient,
    input: Readonly<ReopenInput>,
  ): Promise<boolean> {
    const { repo, host, check, issue } = input;
    if (issue.reopens >= MAX_REOPENS) {
      await this.#suite.saveIssue(repo, host, check, {
        ...issue,
        state: 'dismissed',
      });
      await this.#errors.say(
        api,
        repo,
        issue.number,
        this.#report.leftClosedComment(check),
      );
      return false;
    }
    await api.editIssue(repo, issue.number, {
      state: 'open',
      state_reason: 'reopened',
    });
    await this.#suite.saveIssue(repo, host, check, {
      ...issue,
      state: 'open',
      reopens: issue.reopens + 1,
    });
    await this.#errors.say(
      api,
      repo,
      issue.number,
      this.#report.reopenedComment(check, host),
    );
    return true;
  }
}
