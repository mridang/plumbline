/**
 * @packageDocumentation
 *
 * Closing and reopening the issues of the app: an issue whose problem is gone,
 * whose check the rules turned off or whose site the repository no longer
 * deploys is closed with a comment that says why; one a person closed while
 * its problem is still there is reopened, up to {@link MAX_REOPENS} times.
 */

import { sink } from '@/utils/log';
import { GitHubCalls } from './github-calls';
import { IssueOrigin } from './origin';
import { MAX_REOPENS } from './publishing';
import type { GitHubClient } from '@/lib/github';
import type { CloseReason, RunReportWriter } from './report-writer';
import type { CheckLookup } from './ports';
import type { CloseContext, SiteReport } from './publishing';
import type { IssueRepository, StoredIssue } from './state';

const gitHubCalls = new GitHubCalls();
const issueOrigin = new IssueOrigin();

/** Closes and reopens the issues of the app. */
export class IssueCloser {
  readonly #suite: IssueRepository;
  readonly #report: RunReportWriter;

  /**
   * Make the closer.
   *
   * @param suite - the stored issues
   * @param report - the words of the comments
   */
  public constructor(suite: IssueRepository, report: RunReportWriter) {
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
    // The rule runs, but what it finds is below what opens an issue (or issues are off).
    return anyFinding || report.level === 'off' ? 'level' : 'fixed';
  }
}
