/**
 * @packageDocumentation
 *
 * Follows what a person did to an issue of the app, unless the repository's
 * checks are off: the repositories module knows whether they are, the issues
 * module knows what became of the issue.
 */

import type { GitHubClient } from '@/lib/github';
import type {
  FollowingService,
  IssueDelivery,
} from '@/domain/modules/following';
import type { DisabledRepository } from '@/domain/modules/repositories';

/** What the workflow is made of. */
export interface ApplyIssueEventDependencies {
  /** Which repositories are off. */
  readonly disabled: Pick<DisabledRepository, 'isRepoDisabled'>;
  /** Follows what people do to the issues the app opened. */
  readonly following: Pick<FollowingService, 'events'>;
}

/** Applies an `issues` delivery to the issues of the app. */
export class ApplyIssueEvent {
  readonly #d: ApplyIssueEventDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: ApplyIssueEventDependencies) {
    this.#d = deps;
  }

  /**
   * Follow what a person did to an issue of the app. A repository whose checks
   * are off is left alone. `makeApi` is only called when the app has to answer
   * on GitHub.
   *
   * @param slug - the app's slug
   * @param delivery - the delivery
   * @param makeApi - makes the GitHub client
   */
  public async run(
    slug: string,
    delivery: Readonly<IssueDelivery>,
    makeApi: () => Promise<GitHubClient>,
  ): Promise<void> {
    const repo = delivery.repository?.full_name;
    if (repo && (await this.#d.disabled.isRepoDisabled(repo))) {
      return;
    }
    await this.#d.following.events.handleIssueEvent(slug, delivery, makeApi);
  }
}
