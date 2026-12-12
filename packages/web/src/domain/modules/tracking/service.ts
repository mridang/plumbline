/**
 * @packageDocumentation
 *
 * Tracking the problems of a check as issues. A check that finds a problem and
 * has no issue opens one, while the run's budget of new issues lasts. An issue
 * whose problem changed is edited, and one whose problem is back is reopened
 * with a comment. An issue a person closed while the problem is still there
 * stays closed, until its problem changes, and is reopened a few times at most.
 * A claim makes sure two deliveries for one check cannot open two issues.
 *
 * @example
 * ```ts
 * const syncer = new CheckSyncer(store, words, errors, fingerprint);
 * const action = await syncer.syncCheck(context, report, budget, check, found, stored, now);
 * ```
 */

import { ISSUE_LABEL, MAX_REOPENS } from './model';
import type {
  IssueBudget,
  StoredFinding,
  StoredIssue,
  SyncAction,
  SyncContext,
  SyncedReport,
} from './model';
import type { Fingerprint, IssueErrors, SyncStore, SyncWords } from './ports';

/** Syncs the issue of one check. */
export class CheckSyncer {
  readonly #suite: SyncStore;
  readonly #report: SyncWords;
  readonly #errors: IssueErrors;
  readonly #fingerprint: Fingerprint;

  /**
   * Make the syncer.
   *
   * @param suite - the stored issues
   * @param report - the words of issues and comments
   * @param errors - the calls to GitHub that tell a gone issue from a refusal
   * @param fingerprint - fingerprints the findings of a check
   */
  public constructor(
    suite: SyncStore,
    report: SyncWords,
    errors: IssueErrors,
    fingerprint: Fingerprint,
  ) {
    this.#suite = suite;
    this.#report = report;
    this.#errors = errors;
    this.#fingerprint = fingerprint;
  }

  /**
   * Brings the issue of one check in line with what it found. `stored` is what the
   * app knows of the issue; an issue that a person closed and that the app leaves
   * closed is not touched, and a new issue takes one of the budget's places.
   *
   * @param context - the repository, the host and the GitHub client
   * @param report - the run that found the problems
   * @param budget - the new issues the run may still open; spent as it opens them
   * @param check - the check's id
   * @param found - what the check found
   * @param stored - the issue the app knows of the check, if any
   * @param now - the time of the run
   * @returns what was done about the issue
   */
  public async syncCheck(
    context: Readonly<SyncContext>,
    report: Readonly<SyncedReport>,
    budget: IssueBudget,
    check: string,
    found: readonly StoredFinding[],
    stored: Readonly<StoredIssue> | undefined,
    now: Date,
  ): Promise<SyncAction> {
    const { api, repo, host } = context;
    const signature = await this.#fingerprint.signatureOf(found);
    const text = this.#report.checkIssueText({
      repo,
      host,
      url: report.url,
      sha: report.sha,
      check,
      findings: found,
      source: report.source,
      problems: report.problems,
      ...(report.pageUrl ? { pageUrl: report.pageUrl } : {}),
    });
    if (
      stored?.state === 'opening' &&
      now.getTime() - Date.parse(stored.signature) < this.#suite.claimMs
    ) {
      return 'none';
    }
    const current = stored?.state === 'opening' ? null : stored;

    if (current) {
      const left = current.state === 'dismissed';
      if (left && current.reopens >= MAX_REOPENS) {
        return 'none';
      }
      if (left && current.signature === signature) {
        return 'none';
      }
      if (current.state === 'open' && current.signature === signature) {
        return 'none';
      }
      const reopening = current.state !== 'open';
      try {
        const where = reopening ? await context.origin() : '';
        await context.pause();
        await api.editIssue(repo, current.number, {
          ...text,
          ...(reopening ? { state: 'open', state_reason: 'reopened' } : {}),
        });
        await this.#suite.saveIssue(repo, host, check, {
          number: current.number,
          state: 'open',
          signature,
          reopens: current.reopens,
        });
        if (reopening) {
          await context.pause();
          await this.#errors.say(
            api,
            repo,
            current.number,
            left
              ? this.#report.changedComment(where)
              : this.#report.backComment(where),
          );
        }
        return reopening ? 'reopened' : 'updated';
      } catch (error) {
        if (!this.#errors.isGone(error)) {
          throw error;
        }
        await this.#suite.forgetIssue(repo, current.number);
      }
    }

    if (budget.remaining <= 0) {
      // eslint-disable-next-line functional/immutable-data -- the budget is one counter shared by every check of the run
      budget.deferred += 1;
      return 'none';
    }
    if (!(await this.#suite.claimNewIssue(repo, host, check, now))) {
      return 'none';
    }
    try {
      await context.pause();
      const created = await api.openIssue(repo, {
        ...text,
        labels: [ISSUE_LABEL],
      });
      await this.#suite.saveIssue(repo, host, check, {
        number: created.number,
        state: 'open',
        signature,
        reopens: 0,
      });
      // eslint-disable-next-line functional/immutable-data -- the budget is one counter shared by every check of the run
      budget.remaining -= 1;
      // eslint-disable-next-line functional/immutable-data -- the budget is one counter shared by every check of the run
      budget.last = created.number;
    } catch (error) {
      await this.#suite.releaseIssueClaim(repo, host, check);
      throw error;
    }
    return 'opened';
  }
}
