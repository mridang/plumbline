/**
 * @packageDocumentation
 *
 * How the issues module reads what GitHub answers, and the one thing it says
 * on an issue: a comment that cannot be made must not undo the change it
 * describes.
 */

import { sink } from '@/utils/log';
import { GitHubError } from '@/lib/github';
import type { GitHubClient } from '@/lib/github';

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
