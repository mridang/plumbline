/**
 * @packageDocumentation
 *
 * Closing the issues of a site. An issue is closed when its problem is fixed,
 * when its check is turned off or removed, or when the repository no longer
 * deploys the site, and a comment says why. A person who closes an issue while
 * the problem is still there gets it reopened, a few times at most. A closing
 * that GitHub refuses stops the run, and an issue that is gone is only
 * forgotten.
 *
 * @example
 * ```ts
 * const closer = new IssueCloser(store, words, errors, origins);
 * await closer.closeUndeployed(api, { repo, hosts, sha, source });
 * ```
 */

import { sink } from '@/utils/log';
import { MAX_REOPENS } from './model';
import type { GitHubClient } from '@/lib/github';
import type {
  CloseContext,
  CloseReason,
  ClosingRun,
  ReopenInput,
  StoredIssue,
  UndeployedInput,
} from './model';
import type {
  CloserStore,
  CloserWords,
  IssueErrors,
  OriginLookup,
  ReasonChecks,
} from './ports';

/** Closes and reopens the issues of the app. */
export class IssueCloser {
  readonly #suite: CloserStore;
  readonly #report: CloserWords;
  readonly #errors: IssueErrors;
  readonly #origins: OriginLookup;

  /**
   * Make the closer.
   *
   */
  public constructor(
    suite: CloserStore,
    report: CloserWords,
    errors: IssueErrors,
    origins: OriginLookup,
  ) {
    this.#suite = suite;
    this.#report = report;
    this.#errors = errors;
    this.#origins = origins;
  }

  /**
   * Closes the issue of a check, as done, and says why. An issue that is gone is
   * only forgotten here. A comment that fails does not undo the closing.
   *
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
        if (!this.#errors.isGone(error)) {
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
      await this.#errors.say(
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
   *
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
        await this.#errors.say(
          api,
          repo,
          legacy.number,
          this.#report.replacedComment(),
        );
      } catch (error) {
        if (!this.#errors.isGone(error)) {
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
   *
   */
  public async closeUndeployed(
    api: GitHubClient,
    input: Readonly<UndeployedInput>,
  ): Promise<void> {
    const { repo, hosts, sha, source } = input;
    const reason = input.reason ?? 'undeployed';
    const pause = input.pause ?? (async () => {});
    const origin = this.#origins.originOf(api, repo, sha);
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
        if (this.#errors.isThrottled(error)) {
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
        if (this.#errors.isThrottled(error)) {
          throw error;
        }
        sink.error('issue retire failed', repo, legacy.host, error);
      }
    }
  }

  /**
   * Reopens, with a comment, the issue a person closed while its problem is still
   * there. Once the issue has been reopened {@link MAX_REOPENS} times it is left
   * closed and marked dismissed, and that is said on it.
   *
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

  /**
   * Why an open issue of a check that reports nothing now is closed, from the
   * rules of the run: the check is gone from the catalogue, it is off, its level
   * no longer raises an issue, or the problem is fixed.
   *
   */
  public reasonToClose(
    checks: ReasonChecks,
    check: string,
    report: Readonly<ClosingRun>,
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
