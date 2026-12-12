/**
 * @packageDocumentation
 *
 * Putting a run's findings on GitHub. A site that is live gets one issue for
 * each check that finds a problem on it: opened when the check first fails,
 * edited when what it finds changes, closed when the problem is gone or the
 * rules stop asking for the check, and reopened if a person closes it while the
 * problem is still there. The closing and the tracking of an issue are the
 * closing and tracking modules, reached through ports. A preview gets a check
 * run on the commit it was built from, which GitHub shows on the pull request.
 */

import { sink } from '@/utils/log';
import { CHECK_NAME, MAX_NEW_ISSUES, WRITE_PAUSE_MS } from './model';
import type {
  CloseContext,
  IssueAction,
  IssueBudget,
  PreviewReport,
  SiteReport,
  StoredFinding,
} from './model';
import type { GitHubClient } from '@/lib/github';
import type {
  CheckLookup,
  CheckSyncerPort,
  Fingerprint,
  IssueCloserPort,
  IssueErrors,
  IssueStore,
  IssueWords,
  OriginLookup,
} from './ports';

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
  readonly #closer: IssueCloserPort;
  readonly #syncer: CheckSyncerPort;
  readonly #errors: IssueErrors;
  readonly #origins: OriginLookup;
  readonly #fingerprint: Fingerprint;

  /**
   * Make the publisher.
   *
   */
  public constructor(
    suite: IssueStore,
    report: IssueWords,
    checks: CheckLookup,
    closer: IssueCloserPort,
    syncer: CheckSyncerPort,
    errors: IssueErrors,
    origins: OriginLookup,
    fingerprint: Fingerprint,
  ) {
    this.#suite = suite;
    this.#report = report;
    this.#checks = checks;
    this.#closer = closer;
    this.#syncer = syncer;
    this.#errors = errors;
    this.#origins = origins;
    this.#fingerprint = fingerprint;
  }

  /**
   * A budget of {@link MAX_NEW_ISSUES} new issues, or `max`.
   *
   */
  public issueBudget(max = MAX_NEW_ISSUES): IssueBudget {
    return { remaining: max, deferred: 0 };
  }

  /** Waits {@link WRITE_PAUSE_MS}. */
  public async pauseBetweenWrites(): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, WRITE_PAUSE_MS);
    });
  }

  /**
   * A fingerprint of a set of findings: the same findings give the same text in any order.
   *
   */
  public async signatureOf(
    findings: readonly StoredFinding[],
  ): Promise<string> {
    return this.#fingerprint.signatureOf(findings);
  }

  /**
   * Where a change came in, for a comment: the pull request that contains the
   * commit, when GitHub will say, and the commit. Looked up once, however many
   * sites ask for it.
   *
   */
  public originOf(
    api: GitHubClient,
    repo: string,
    sha: string | null,
  ): () => Promise<string> {
    return this.#origins.originOf(api, repo, sha);
  }

  /**
   * Brings the issues of a site in line with the run, one issue for each check.
   * A check that finds a problem and has no issue opens one (while the run's
   * budget lasts); one that has an issue edits it when what it finds changed. A
   * check that finds nothing closes its issue, saying whether the problem was
   * fixed or the rules stopped asking for it. An issue a person closed while the
   * problem was there is left closed once the app has reopened it a few times,
   * and until the problem changes before that. Two
   * deliveries for one check cannot open two issues: one claims the right first.
   * A failure for one check does not stop the others, except GitHub refusing the
   * app, which stops the run so it does not make things worse.
   *
   */
  public async syncIssues(
    api: GitHubClient,
    report: Readonly<SiteReport>,
    now = new Date(),
  ): Promise<Map<string, IssueAction>> {
    const { repo, host, sha, source, level, findings, notRun } = report;
    const pause = report.pause ?? (async () => {});
    const origin = report.origin ?? this.#origins.originOf(api, repo, sha);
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
        if (this.#errors.isThrottled(error)) {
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
          this.#closer.reasonToClose(
            this.#checks,
            check,
            report,
            all.has(check),
          ),
        );
        // eslint-disable-next-line functional/immutable-data -- the result map is filled as each issue is closed
        actions.set(check, 'closed');
      } catch (error) {
        if (this.#errors.isThrottled(error)) {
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
   *
   */
  public async noteDeferred(
    api: GitHubClient,
    repo: string,
    budget: Readonly<IssueBudget>,
  ): Promise<void> {
    if (budget.deferred > 0 && budget.last !== undefined) {
      await this.#errors.say(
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
   *
   */
  public async closeUndeployed(
    ...args: Parameters<IssueCloserPort['closeUndeployed']>
  ): Promise<void> {
    await this.#closer.closeUndeployed(...args);
  }

  /**
   * Reopens, with a comment, the issue a person closed while its problem is still
   * there; false when the limit is reached.
   *
   */
  public async reopenIssue(
    ...args: Parameters<IssueCloserPort['reopenIssue']>
  ): Promise<boolean> {
    return this.#closer.reopenIssue(...args);
  }

  /**
   * Reports a run of a preview as a finished check on the commit it was built from.
   *
   */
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

  /**
   * Reports that a preview could not be reached, so the missing check is explained.
   *
   */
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
