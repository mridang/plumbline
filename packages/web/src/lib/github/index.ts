/**
 * @packageDocumentation
 *
 * A GitHub API client, with nothing else. It knows how to call GitHub and
 * decode what comes back; it does not read any settings, does not sign anyone
 * in, and does not know what the app stores.
 *
 * The parts:
 *
 * - `api/` is the REST client, {@link GitHubClient}. It is built with a bearer
 *   token (an installation's, or a person's) and an injected `fetch`, and throws
 *   a {@link GitHubError} carrying the HTTP status when a call fails. Its
 *   operations live in `api/resources/`, one module per kind of resource
 *   (repositories, issues, pulls, checks, dispatch), each taking the calls it
 *   needs as its first argument.
 * - `auth/` is the GitHub App's own authentication: {@link GitHubAppClient}
 *   signs the app's JWT and exchanges it for an installation token. It is built
 *   from {@link GitHubAppCredentials}, which the app reads from its own settings.
 * - `transport/` is the JSON request layer both clients use, {@link JsonClient},
 *   and the {@link Result} it returns, which never throws for a failed call.
 *
 * Signing people in with GitHub is Better Auth's job. The app's own linking of
 * accounts is its own code, outside this library.
 *
 * ```ts
 * import { GitHubAppClient, GitHubClient } from '@/lib/github';
 *
 * const app = new GitHubAppClient({ appId, slug, privateKey });
 * const token = await app.installationToken(installationId, fetch);
 * if (token.ok) {
 *   const api = new GitHubClient(token.value.token, fetch);
 *   const repos = await api.repositories();
 * }
 * ```
 */

export {
  AccessiblePageSchema,
  GitHubClient,
  GitHubError,
  InstallationsPageSchema,
  TooLargeError,
} from './api';
export type {
  CheckRun,
  IssueChange,
  IssueRef,
  NewIssue,
  PullRef,
  Repo,
} from './api';
export { GitHubAppClient } from './auth/app';
export type { GitHubAppCredentials } from './auth/app';
export { JsonClient } from './transport/json';
export type { JsonRequest } from './transport/json';
export type { Failed, Result, Succeeded } from './transport/result';
