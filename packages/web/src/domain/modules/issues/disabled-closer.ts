/**
 * @packageDocumentation
 *
 * Closing the open issues of a repository whose checks were turned off, with an
 * explanation, using the app's installation. Nothing here opens an issue, a
 * check run or a notification. Turning the checks off is the work of the
 * `pause-repository` workflow, which stores the flag first.
 */

import { sink } from '@/utils/log';

import type { GithubAccess } from './ports';
import type { SuitePublisher } from './publisher';

/** What closing the issues can be given in place of the real thing, for tests. */
export interface CloseDeps {
  /** The pause between two writes to GitHub. */
  readonly pause?: () => Promise<void>;
}

/** Closes the issues of a repository whose checks are off. */
export class DisabledIssueCloser {
  readonly #github: GithubAccess;
  readonly #publisher: SuitePublisher;

  /**
   * Make the closer.
   *
   * @param github - the installations of repositories, and GitHub as the app
   * @param publisher - closes the issues
   */
  public constructor(github: GithubAccess, publisher: SuitePublisher) {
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
