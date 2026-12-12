/**
 * @packageDocumentation
 *
 * Turning off the checks of a repository. The flag is stored first, so
 * webhooks that arrive meanwhile are discarded; then the repository's open
 * issues are closed with an explanation, in the background. Nothing here opens
 * an issue, a check run or a notification.
 */

import type { CloseDeps, FollowingService } from '@/domain/modules/following';
import type { DisabledRepository } from '@/domain/modules/repositories';

/** What turning checks off can be given in place of the real thing, for tests. */
export interface PauseDeps extends CloseDeps {
  /** Where the time comes from. */
  readonly now?: () => Date;
}

/** What the workflow is made of. */
export interface PauseRepositoryDependencies {
  /** Which repositories are off, and turning them off. */
  readonly disabled: Pick<DisabledRepository, 'disableRepo' | 'stopChecking'>;
  /** Closes the issues of a repository that is off. */
  readonly following: Pick<FollowingService, 'disabledCloser'>;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}

/** Turns the checks of a repository off and closes its issues. */
export class PauseRepository {
  readonly #d: PauseRepositoryDependencies;

  /**
   * Make the workflow.
   *
   * @param deps - the services it works with
   */
  public constructor(deps: PauseRepositoryDependencies) {
    this.#d = deps;
  }

  /**
   * Turns off the checks of the repository: stores the flag, stops its sites
   * showing as checking, and closes its open issues in the background. Already
   * off: nothing more happens.
   *
   * @param userId - the person
   * @param repo - the repository
   * @param deps - what can be given in place of the real thing
   */
  public async run(
    userId: number,
    repo: string,
    deps: PauseDeps = {},
  ): Promise<void> {
    const now = deps.now ?? (() => new Date());
    const changed = await this.#d.disabled.disableRepo(
      userId,
      repo,
      now().toISOString(),
    );
    await this.#d.disabled.stopChecking(repo);
    if (changed) {
      this.#d.background(
        this.#d.following.disabledCloser.closeIssuesOfDisabled(repo, deps),
      );
    }
  }
}
