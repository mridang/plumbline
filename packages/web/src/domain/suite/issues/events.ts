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

import type { Delivery } from '@/domain/modules/github';
import type { DisabledRepository } from '@/domain/modules/repositories';
import type { SuiteRepository } from '../repositories/state';
import type { SuitePublisher } from './publisher';
import type { GitHubClient } from '@/lib/github';

/** Looks after the issues the app opened when people change them. */
export class IssueEventHandler {
  readonly #disabled: DisabledRepository;
  readonly #suite: SuiteRepository;
  readonly #publisher: SuitePublisher;

  /**
   * Make the handler.
   *
   * @param disabled - the repositories whose checks are off
   * @param suite - the stored issues
   * @param publisher - reopens issues
   */
  public constructor(
    disabled: DisabledRepository,
    suite: SuiteRepository,
    publisher: SuitePublisher,
  ) {
    this.#disabled = disabled;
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
   * became of it. `makeApi` is only called when the app has to answer on GitHub.
   *
   * @param slug - the app's slug
   * @param delivery - the delivery
   * @param makeApi - makes the GitHub client
   */
  public async handleIssueEvent(
    slug: string,
    delivery: Readonly<Delivery>,
    makeApi: () => Promise<GitHubClient>,
  ): Promise<void> {
    const repo = delivery.repository?.full_name;
    const number = delivery.issue?.number;
    if (!repo || number === undefined) {
      return;
    }
    if (await this.#disabled.isRepoDisabled(repo)) {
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
      // Any other change leaves the stored issue as it is.
    }
  }
}
