/**
 * @packageDocumentation
 *
 * Where a change came in, for the comments the app makes on an issue.
 */

import type { GitHubClient } from '@/lib/github';

/** Works out where an issue came from. */
export class IssueOrigin {
  /**
   * Where a change came in, for a comment: the pull request that contains the
   * commit, when GitHub will say (it needs read access to pull requests), and
   * the commit. A failure to find the pull request just leaves it out. The
   * answer is looked up once, however many sites ask for it.
   */
  public originOf(
    api: GitHubClient,
    repo: string,
    sha: string | null,
  ): () => Promise<string> {
    // eslint-disable-next-line functional/no-let -- remembers the lookup, so it is made once however many sites ask
    let answer: Promise<string> | undefined;
    return async () => {
      answer ??= (async () => {
        if (!sha) {
          return 'the latest deployment';
        }
        const commit = `commit \`${sha.slice(0, 7)}\``;
        try {
          const [pull] = await api.pullRequestsOf(repo, sha);
          return pull ? `#${pull.number} (${commit})` : commit;
        } catch {
          return commit;
        }
      })();
      return answer;
    };
  }
}
