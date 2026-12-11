/**
 * @packageDocumentation
 *
 * Turning off the checks of a repository. The flag is stored first, so
 * webhooks that arrive meanwhile are discarded; then the repository's open
 * issues are closed with an explanation, using the app's installation. Nothing
 * here opens an issue, a check run or a notification.
 */

import { sink } from '@/utils/log';

import type { GithubService, GithubRepository } from '@/domain/modules/github';
import type { DisabledRepository } from '@/domain/modules/repositories';
import type { SuitePublisher } from './publisher';

/** What turning checks off can be given in place of the real thing, for tests. */
export interface PauseDeps {
  /** The pause between two writes to GitHub. */
  readonly pause?: () => Promise<void>;
  readonly now?: () => Date;
}

/** Turns the checks of a repository off and closes its issues. */
export class RepoPauser {
  readonly #disabled: DisabledRepository;
  readonly #github: GithubRepository;
  readonly #api: Pick<GithubService, 'config' | 'installationClient'>;
  readonly #publisher: SuitePublisher;
  readonly #background: (work: Promise<unknown>) => void;

  /**
   * Make the pauser.
   *
   * @param disabled - the repositories whose checks are off
   * @param github - the installations of repositories
   * @param api - talks to GitHub as the app
   * @param publisher - closes the issues
   * @param background - runs work after the response has been sent
   */
  public constructor(
    disabled: DisabledRepository,
    github: GithubRepository,
    api: Pick<GithubService, 'config' | 'installationClient'>,
    publisher: SuitePublisher,
    background: (work: Promise<unknown>) => void,
  ) {
    this.#disabled = disabled;
    this.#github = github;
    this.#api = api;
    this.#publisher = publisher;
    this.#background = background;
  }

  /**
   * Close every open issue of the repository, saying why. A failure is logged, never raised.
   *
   * @param repo - the repository
   * @param deps - what can be given in place of the real thing
   */
  public async closeIssuesOfDisabled(
    repo: string,
    deps: PauseDeps = {},
  ): Promise<void> {
    try {
      const installation = await this.#github.installationOfRepo(repo);
      if (!this.#api.config || installation === undefined) {
        return;
      }
      const api = await this.#api.installationClient(installation);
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

  /**
   * Turns off the checks of the repository: stores the flag, stops its sites
   * showing as checking, and closes its open issues in the background. Already
   * off: nothing more happens.
   *
   * @param userId - the person
   * @param repo - the repository
   * @param deps - what can be given in place of the real thing
   */
  public async pauseRepo(
    userId: number,
    repo: string,
    deps: PauseDeps = {},
  ): Promise<void> {
    const now = deps.now ?? (() => new Date());
    const changed = await this.#disabled.disableRepo(
      userId,
      repo,
      now().toISOString(),
    );
    await this.#disabled.stopChecking(repo);
    if (changed) {
      this.#background(this.closeIssuesOfDisabled(repo, deps));
    }
  }
}
