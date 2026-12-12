/**
 * @packageDocumentation
 *
 * Closing the issues of a site on GitHub. When a check's problem is fixed, the
 * check is turned off or removed, or the repository stops deploying the site,
 * the issue is closed with a comment that says why. When a person closes an
 * issue whose problem is still there, the issue is reopened, a few times at
 * most. The module owns no table: the store of the issues, the words of the
 * comments, the GitHub error tests and the origin lookup come in through ports.
 *
 * Other code imports it only through this barrel and gets its instances from
 * `services()`.
 *
 * @example
 * ```ts
 * import { GitHubCalls, IssueCloser } from '@/domain/modules/closing';
 *
 * const closer = new IssueCloser(store, words, new GitHubCalls(), origins);
 * await closer.closeUndeployed(api, { repo, hosts, sha, source });
 * ```
 */

export { IssueCloser } from './service';
export { GitHubCalls } from './model';
