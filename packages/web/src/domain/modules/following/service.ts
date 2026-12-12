/**
 * @packageDocumentation
 *
 * What people do to the issues the app opened. The app tracks the issue of each
 * check, so it can reopen one it closed when the problem comes back, and it
 * reopens one a person closes while the problem is still there, with a note
 * that says how to turn the check off instead. After {@link MAX_REOPENS}
 * reopenings it leaves the issue closed, so the app never fights a person.
 * GitHub tells it when an issue is closed, reopened or deleted; what the app
 * did itself comes back as an event from its own account and is ignored.
 */

import { sink } from '@/utils/log';
import type { CloseDeps, IssueDelivery } from './model';
import type { GithubAccess, IssuePublisher, IssueStore } from './ports';
import type { GitHubClient } from '@/lib/github';

/** Looks after the issues the app opened when people change them. */
export class IssueEventHandler {
  readonly #suite: IssueStore;
  readonly #publisher: IssuePublisher;

  /**
   * Make the handler.
   *
   * @param suite - the stored issues
   * @param publisher - reopens issues
   */
  public constructor(suite: IssueStore, publisher: IssuePublisher) {
    this.#suite = suite;
    this.#publisher = publisher;
  }

  /**
   * The name GitHub gives a GitHub App's account, as the sender of what it did.
   *
   * @param slug - the app's slug
   * @returns the login
   */
  public botLogin(slug: string): string {
    return `${slug}[bot]`;
  }

  /**
   * Whether the app opened an issue of the delivery's repository, and what
   * became of it. A repository whose checks are off is not asked about here:
   * the `apply-issue-event` workflow checks that first. `makeApi` is only called when the app has to answer on GitHub.
   *
   * @param slug - the app's slug
   * @param delivery - the delivery
   * @param makeApi - makes the GitHub client
   */
  public async handleIssueEvent(
    slug: string,
    delivery: Readonly<IssueDelivery>,
    makeApi: () => Promise<GitHubClient>,
  ): Promise<void> {
    const repo = delivery.repository?.full_name;
    const number = delivery.issue?.number;
    if (!repo || number === undefined) {
      return;
    }
    const stored = await this.#suite.issueNumbered(repo, number);
    if (!stored) {
      return;
    }
    if (delivery.action === 'deleted') {
      await this.#suite.forgetIssue(repo, number);
      return;
    }
    if (delivery.sender?.login === this.botLogin(slug)) {
      return;
    }
    const { host, check, ...issue } = stored;
    if (delivery.action === 'closed' && stored.state === 'open') {
      await this.#publisher.reopenIssue(await makeApi(), {
        repo,
        host,
        check,
        issue,
      });
    } else if (delivery.action === 'reopened' && stored.state !== 'open') {
      await this.#suite.saveIssue(repo, host, check, {
        ...issue,
        state: 'open',
      });
    } else {
      // any other change leaves the stored issue as it is
    }
  }
}

/** Closes the issues of a repository whose checks are off. */
export class DisabledIssueCloser {
  readonly #github: GithubAccess;
  readonly #publisher: IssuePublisher;

  /**
   * Make the closer.
   *
   * @param github - the installations of repositories, and GitHub as the app
   * @param publisher - closes the issues
   */
  public constructor(github: GithubAccess, publisher: IssuePublisher) {
    this.#github = github;
    this.#publisher = publisher;
  }

  /**
   * Close every open issue of the repository, saying why. A failure is logged, never raised.
   *
   * @param repo - the repository
   * @param deps - what can be given in place of the real thing
   */
  public async closeIssuesOfDisabled(
    repo: string,
    deps: CloseDeps = {},
  ): Promise<void> {
    try {
      const installation = await this.#github.installationOfRepo(repo);
      if (!this.#github.isConfigured() || installation === undefined) {
        return;
      }
      const api = await this.#github.installationClient(installation);
      await this.#publisher.closeUndeployed(api, {
        repo,
        hosts: new Set(),
        sha: null,
        source: null,
        pause: deps.pause ?? (async () => this.#publisher.pauseBetweenWrites()),
        reason: 'disabled',
      });
    } catch (error) {
      sink.error('closing issues of a disabled repository failed', repo, error);
    }
  }
}

/** The follow-up of the issues the app opened: what people do to them, and a repository turned off. */
export class FollowingService {
  /** Follows what people do to the issues the app opened. */
  public readonly events: IssueEventHandler;
  /** Closes the issues of a repository whose checks are off. */
  public readonly disabledCloser: DisabledIssueCloser;

  /**
   * Make the service.
   *
   * @param store - the stored issues
   * @param publisher - reopens and closes issues
   * @param github - GitHub as the app
   */
  public constructor(
    store: IssueStore,
    publisher: IssuePublisher,
    github: GithubAccess,
  ) {
    this.events = new IssueEventHandler(store, publisher);
    this.disabledCloser = new DisabledIssueCloser(github, publisher);
  }
}
