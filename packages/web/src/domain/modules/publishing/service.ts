/**
 * @packageDocumentation
 *
 * Putting a run's findings on GitHub. A site that is live gets one issue for
 * each check that finds a problem on it: opened when the check first fails,
 * edited when what it finds changes, closed when the problem is gone or the
 * rules stop asking for the check, and reopened if a person closes it while the
 * problem is still there (see `events.ts`). A first run on a site with
 * many problems opens only a few issues at once, so the repository is not
 * flooded; the rest follow on the next runs. A preview gets a check run on the
 * commit it was built from, which GitHub shows on the pull request.
 */

import { sink } from '@/utils/log';
import { GitHubError } from '@/lib/github';
import {
  CHECK_NAME,
  ISSUE_LABEL,
  IssueOrigin,
  IssueSignature,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  WRITE_PAUSE_MS,
} from './model';
import type {
  CloseContext,
  CloseReason,
  IssueAction,
  IssueBudget,
  PreviewReport,
  SiteReport,
  StoredFinding,
  StoredIssue,
} from './model';
import type { GitHubClient } from '@/lib/github';
import type { CheckLookup, IssueStore, IssueWords } from './ports';

export {
  CHECK_NAME,
  ISSUE_LABEL,
  MAX_NEW_ISSUES,
  MAX_REOPENS,
  WRITE_PAUSE_MS,
} from './model';
export type {
  IssueAction,
  IssueBudget,
  PreviewReport,
  SiteReport,
} from './model';

/** The findings of a run by check, in the order the checks first appear. */
function byCheck(
  findings: readonly StoredFinding[],
): Map<string, StoredFinding[]> {
  return Map.groupBy(findings, (found) => found.id);
}

/** Puts a run's findings on GitHub as issues and check runs. */
export class SuitePublisher {
  readonly #report: IssueWords;
  readonly #checks: CheckLookup;
  readonly #suite: IssueStore;
  readonly #closer: IssueCloser;
  readonly #syncer: CheckSyncer;

  /**
   * Make the publisher.
   *
   * @param suite - the stored issues
   * @param report - the words of issues and check runs
   * @param checks - the checks the issues are about
   */
  public constructor(
    suite: IssueStore,
    report: IssueWords,
    checks: CheckLookup,
  ) {
    this.#suite = suite;
    this.#report = report;
    this.#checks = checks;
    this.#closer = new IssueCloser(suite, report);
    this.#syncer = new CheckSyncer(suite, report);
  }

  /** A budget of {@link MAX_NEW_ISSUES} new issues, or `max`. */
  public issueBudget(max = MAX_NEW_ISSUES): IssueBudget {
    return { remaining: max, deferred: 0 };
  }

  /** Waits {@link WRITE_PAUSE_MS}. */
  public async pauseBetweenWrites(): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, WRITE_PAUSE_MS);
    });
  }

  /** A fingerprint of a set of findings: the same findings give the same text in any order. */
  public async signatureOf(
    findings: readonly StoredFinding[],
  ): Promise<string> {
    return issueSignature.signatureOf(findings);
  }

  /**
   * Where a change came in, for a comment: the pull request that contains the
   * commit, when GitHub will say, and the commit. Looked up once, however many
   * sites ask for it.
   */
  public originOf(
    api: GitHubClient,
    repo: string,
    sha: string | null,
  ): () => Promise<string> {
    return issueOrigin.originOf(api, repo, sha);
  }

  /**
   * Brings the issues of a site in line with the run, one issue for each check.
   * A check that finds a problem and has no issue opens one (while the run's
   * budget lasts); one that has an issue edits it when what it finds changed. A
   * check that finds nothing closes its issue, saying whether the problem was
   * fixed or the rules stopped asking for it. An issue a person closed while the
   * problem was there is left closed once the app has reopened it
   * {@link MAX_REOPENS} times, and until the problem changes before that. Two
   * deliveries for one check cannot open two issues: one claims the right first.
   * A failure for one check does not stop the others, except GitHub refusing the
   * app, which stops the run so it does not make things worse.
   */
  public async syncIssues(
    api: GitHubClient,
    report: Readonly<SiteReport>,
    now = new Date(),
  ): Promise<Map<string, IssueAction>> {
    const { repo, host, sha, source, level, findings, notRun } = report;
    const pause = report.pause ?? (async () => {});
    const origin = report.origin ?? issueOrigin.originOf(api, repo, sha);
    const budget = report.budget ?? this.issueBudget();
    const context: CloseContext = {
      api,
      repo,
      host,
      sha,
      source,
      origin,
      pause,
    };
    const actions = new Map<string, IssueAction>();

    const legacy = await this.#suite.legacyIssueOf(repo, host);
    if (legacy) {
      await this.#closer.retireLegacy(context, legacy);
    }

    const reported = byCheck(this.#report.reportedFindings(findings, level));
    const all = byCheck(findings);
    const stored = await this.#suite.issuesOfHost(repo, host);
    const notRunChecks = new Set(notRun);

    // eslint-disable-next-line functional/no-loop-statements -- checks are synced one after another, and a throttled GitHub stops the rest
    for (const [check, found] of reported) {
      try {
        // eslint-disable-next-line functional/immutable-data -- the result map is filled as each check settles
        actions.set(
          check,
          await this.#syncer.syncCheck(
            context,
            report,
            budget,
            check,
            found,
            stored.get(check),
            now,
          ),
        );
      } catch (error) {
        if (gitHubCalls.isThrottled(error)) {
          throw error;
        }
        sink.error('issue sync failed', repo, host, check, error);
      }
    }

    // eslint-disable-next-line functional/no-loop-statements -- issues are closed one after another, and a throttled GitHub stops the rest
    for (const [check, issue] of stored) {
      if (
        issue.state !== 'open' ||
        reported.has(check) ||
        notRunChecks.has(check)
      ) {
        continue;
      }
      try {
        await this.#closer.closeIssue(
          context,
          check,
          issue,
          closingReason.reasonToClose(
            this.#checks,
            check,
            report,
            all.has(check),
          ),
        );
        // eslint-disable-next-line functional/immutable-data -- the result map is filled as each issue is closed
        actions.set(check, 'closed');
      } catch (error) {
        if (gitHubCalls.isThrottled(error)) {
          throw error;
        }
        sink.error('issue close failed', repo, host, check, error);
      }
    }
    return actions;
  }

  /**
   * Says on the issue opened last that more problems were found than the run may
   * open issues for, so the missing ones are not a surprise. Nothing is said when
   * everything found room.
   */
  public async noteDeferred(
    api: GitHubClient,
    repo: string,
    budget: Readonly<IssueBudget>,
  ): Promise<void> {
    if (budget.deferred > 0 && budget.last !== undefined) {
      await gitHubCalls.say(
        api,
        repo,
        budget.last,
        this.#report.deferredComment(budget.deferred),
      );
    }
  }

  /**
   * Closes what the repository no longer deploys: the open issues of hosts that
   * are not among `hosts`, and the issues of the old kind of such hosts. With
   * `reason` `disabled` or `config` (and no hosts) it closes them all, because
   * checks for the repository were turned off, by the switch or by its file.
   */
  public async closeUndeployed(
    ...args: Parameters<IssueCloser['closeUndeployed']>
  ): Promise<void> {
    await this.#closer.closeUndeployed(...args);
  }

  /** Reopens, with a comment, the issue a person closed while its problem is still there; false when the limit is reached. */
  public async reopenIssue(
    ...args: Parameters<IssueCloser['reopenIssue']>
  ): Promise<boolean> {
    return this.#closer.reopenIssue(...args);
  }

  /** Reports a run of a preview as a finished check on the commit it was built from. */
  public async publishCheckRun(
    api: GitHubClient,
    report: Readonly<PreviewReport>,
  ): Promise<void> {
    await api.createCheckRun(report.repo, {
      name: CHECK_NAME,
      head_sha: report.sha,
      conclusion: this.#report.conclusionOfReport(report),
      details_url: report.reportUrl ?? report.url,
      ...(report.reportId ? { external_id: report.reportId } : {}),
      output: this.#report.checkRunOutput(report),
    });
  }

  /** Reports that a preview could not be reached, so the missing check is explained. */
  public async publishUnreachable(
    api: GitHubClient,
    repo: string,
    sha: string,
    url: string,
  ): Promise<void> {
    await api.createCheckRun(repo, {
      name: CHECK_NAME,
      head_sha: sha,
      conclusion: 'neutral',
      details_url: url,
      output: {
        title: 'The preview could not be reached',
        summary: `Plumbline could not fetch ${url}, so nothing was checked. A preview that is protected by a login cannot be checked.`,
      },
    });
  }
}

/** Closes and reopens the issues of the app. */
export class IssueCloser {
  readonly #suite: IssueStore;
  readonly #report: IssueWords;

  /**
   * Make the closer.
   *
   * @param suite - the stored issues
   * @param report - the words of the comments
   */
  public constructor(suite: IssueStore, report: IssueWords) {
    this.#suite = suite;
    this.#report = report;
  }

  /**
   * Closes the issue of a check, as done, and says why. An issue that is gone is
   * only forgotten here. A comment that fails does not undo the closing.
   */
  public async closeIssue(
    context: Readonly<CloseContext>,
    check: string,
    stored: Readonly<StoredIssue>,
    reason: CloseReason,
  ): Promise<void> {
    const { api, repo, host, source, sha } = context;
    await context.pause();
    const closed = await api
      .editIssue(repo, stored.number, {
        state: 'closed',
        state_reason: reason === 'fixed' ? 'completed' : 'not_planned',
      })
      .then(() => true)
      .catch((error: unknown) => {
        if (!gitHubCalls.isGone(error)) {
          throw error;
        }
        return false;
      });
    await this.#suite.saveIssue(repo, host, check, {
      number: stored.number,
      state: 'fixed',
      signature: '',
      reopens: stored.reopens,
    });
    if (closed) {
      await context.pause();
      await gitHubCalls.say(
        api,
        repo,
        stored.number,
        this.#report.closingComment(reason, {
          repo,
          host,
          source,
          sha,
          where: reason === 'fixed' ? await context.origin() : '',
        }),
      );
    }
  }

  /**
   * Closes the one issue a host had before issues were kept for each check, once.
   * The issue is closed with a comment unless a person already closed it, and the
   * old record is forgotten, so the checks that still fail get issues of their own.
   */
  public async retireLegacy(
    context: Readonly<CloseContext>,
    legacy: Readonly<{ number: number; state: string }>,
  ): Promise<void> {
    const { api, repo, host } = context;
    if (legacy.state === 'open') {
      await context.pause();
      try {
        await api.editIssue(repo, legacy.number, {
          state: 'closed',
          state_reason: 'not_planned',
        });
        await context.pause();
        await gitHubCalls.say(
          api,
          repo,
          legacy.number,
          this.#report.replacedComment(),
        );
      } catch (error) {
        if (!gitHubCalls.isGone(error)) {
          throw error;
        }
      }
    }
    await this.#suite.retireLegacyIssue(repo, host, legacy.number);
  }

  /**
   * Closes what the repository no longer deploys: the open issues of hosts that
   * are not among `hosts`, and the issues of the old kind of such hosts. With
   * `reason` `disabled` or `config` (and no hosts) it closes them all, because
   * checks for the repository were turned off, by the switch or by its file.
   */
  public async closeUndeployed(
    api: GitHubClient,
    input: Readonly<{
      repo: string;
      hosts: ReadonlySet<string>;
      sha: string | null;
      source: string | null;
      pause?: () => Promise<void>;
      reason?: 'undeployed' | 'disabled' | 'config';
    }>,
  ): Promise<void> {
    const { repo, hosts, sha, source } = input;
    const reason = input.reason ?? 'undeployed';
    const pause = input.pause ?? (async () => {});
    const origin = issueOrigin.originOf(api, repo, sha);
    // eslint-disable-next-line functional/no-loop-statements -- issues are closed one after another, and a throttled GitHub stops the rest
    for (const issue of await this.#suite.openIssuesOf(repo)) {
      if (hosts.has(issue.host)) {
        continue;
      }
      try {
        await this.closeIssue(
          {
            api,
            repo,
            host: issue.host,
            sha,
            source,
            origin,
            pause,
          },
          issue.check,
          issue,
          reason,
        );
      } catch (error) {
        if (gitHubCalls.isThrottled(error)) {
          throw error;
        }
        sink.error('issue close failed', repo, issue.host, issue.check, error);
      }
    }
    // eslint-disable-next-line functional/no-loop-statements -- old issues are retired one after another, and a throttled GitHub stops the rest
    for (const legacy of await this.#suite.legacyIssuesOf(repo)) {
      if (hosts.has(legacy.host)) {
        continue;
      }
      try {
        await this.retireLegacy(
          {
            api,
            repo,
            host: legacy.host,
            sha,
            source,
            origin,
            pause,
          },
          legacy,
        );
      } catch (error) {
        if (gitHubCalls.isThrottled(error)) {
          throw error;
        }
        sink.error('issue retire failed', repo, legacy.host, error);
      }
    }
  }

  /** Reopens, with a comment, the issue a person closed while its problem is still there; false when the limit is reached. */
  public async reopenIssue(
    api: GitHubClient,
    input: Readonly<{
      repo: string;
      host: string;
      check: string;
      issue: Readonly<StoredIssue>;
    }>,
  ): Promise<boolean> {
    const { repo, host, check, issue } = input;
    if (issue.reopens >= MAX_REOPENS) {
      await this.#suite.saveIssue(repo, host, check, {
        ...issue,
        state: 'dismissed',
      });
      await gitHubCalls.say(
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
    await gitHubCalls.say(
      api,
      repo,
      issue.number,
      this.#report.reopenedComment(check, host),
    );
    return true;
  }
}

/** Works out why an issue should be closed. */
export class ClosingReason {
  /** Why an open issue of a check that reports nothing now is closed, from the rules of the run. */
  public reasonToClose(
    checks: CheckLookup,
    check: string,
    report: Readonly<SiteReport>,
    anyFinding: boolean,
  ): CloseReason {
    if (!checks.has(check)) {
      return 'removed';
    }
    const level = report.levels.get(check) ?? 'off';
    if (level === 'off') {
      return 'off';
    }
    return anyFinding || report.level === 'off' ? 'level' : 'fixed';
  }
}

/** Syncs the issue of one check. */
export class CheckSyncer {
  readonly #suite: IssueStore;
  readonly #report: IssueWords;

  /**
   * Make the syncer.
   *
   * @param suite - the stored issues
   * @param report - the words of issues and comments
   */
  public constructor(suite: IssueStore, report: IssueWords) {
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

/** Reads the errors of GitHub calls and comments on issues. */
export class GitHubCalls {
  /** Whether a failure says the issue no longer exists, so a new one has to be opened. */
  public isGone(error: unknown): boolean {
    return (
      error instanceof GitHubError &&
      (error.status === 404 || error.status === 410)
    );
  }

  /** Whether a failure says GitHub is refusing the app for now, so more calls would only make it worse. */
  public isThrottled(error: unknown): boolean {
    return (
      error instanceof GitHubError &&
      (error.status === 403 || error.status === 429)
    );
  }

  /** Comments on an issue; a comment that cannot be made must not undo the change it describes. */
  public async say(
    api: GitHubClient,
    repo: string,
    number: number,
    text: string,
  ): Promise<void> {
    try {
      await api.commentOnIssue(repo, number, text);
    } catch (error) {
      sink.error('issue comment failed', repo, number, error);
    }
  }
}

/** Says why an issue is closed. */
const closingReason = new ClosingReason();

/** The calls to GitHub that tell a gone issue from a refusal. */
const gitHubCalls = new GitHubCalls();

/** Finds where a run came from, once per run. */
const issueOrigin = new IssueOrigin();

/** Fingerprints the problems an issue reported. */
const issueSignature = new IssueSignature();
