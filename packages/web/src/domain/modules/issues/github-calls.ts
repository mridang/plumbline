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

/** Whether a failure says the issue no longer exists, so a new one has to be opened. */
export function isGone(error: unknown): boolean {
  return (
    error instanceof GitHubError &&
    (error.status === 404 || error.status === 410)
  );
}

/** Whether a failure says GitHub is refusing the app for now, so more calls would only make it worse. */
export function isThrottled(error: unknown): boolean {
  return (
    error instanceof GitHubError &&
    (error.status === 403 || error.status === 429)
  );
}

/** Comments on an issue; a comment that cannot be made must not undo the change it describes. */
export async function say(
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
