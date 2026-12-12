/**
 * @packageDocumentation
 *
 * Bringing the issue of one check in line with what the check found: opening
 * it, editing it when the problems changed, reopening it when they come back.
 * Two deliveries for one check cannot open two issues, because one of them
 * claims the right to open it first.
 */

import { GitHubCalls } from './github-calls';
import { IssueSignature } from './signature';
import { CLAIM_MS } from './state';
import { ISSUE_LABEL, MAX_REOPENS } from './publishing';
import type { RunReportWriter } from './report-writer';
import type { StoredFinding } from './model';
import type {
  CloseContext,
  IssueAction,
  IssueBudget,
  SiteReport,
} from './publishing';
import type { IssueRepository, StoredIssue } from './state';

const gitHubCalls = new GitHubCalls();
const issueSignature = new IssueSignature();

/** Syncs the issue of one check. */
export class CheckSyncer {
  readonly #suite: IssueRepository;
  readonly #report: RunReportWriter;

  /**
   * Make the syncer.
   *
   * @param suite - the stored issues
   * @param report - the words of issues and comments
   */
  public constructor(suite: IssueRepository, report: RunReportWriter) {
    this.#suite = suite;
    this.#report = report;
  }

  /** Brings the issue of one check in line with what it found; `stored` is what the app knows of it. */
  public async syncCheck(
    context: Readonly<CloseContext>,
    report: Readonly<SiteReport>,
    budget: IssueBudget,
    check: string,
    found: readonly StoredFinding[],
    stored: Readonly<StoredIssue> | undefined,
    now: Date,
  ): Promise<IssueAction> {
    const { api, repo, host } = context;
    const signature = await issueSignature.signatureOf(found);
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
      now.getTime() - Date.parse(stored.signature) < CLAIM_MS
    ) {
      return 'none';
    }
    const current = stored?.state === 'opening' ? null : stored;

    if (current) {
      const left = current.state === 'dismissed';
      // A person closed it and the app has given up reopening it: it stays closed.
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
          await gitHubCalls.say(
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
        // Someone deleted the issue; forget it and open a new one.
        if (!gitHubCalls.isGone(error)) {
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
