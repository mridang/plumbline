/**
 * @packageDocumentation
 *
 * The client of GitHub: how the app talks to it. It holds the GitHub App's
 * settings, acts as the App on one installation, acts as a person who signed
 * in with GitHub (their token, who they are, which repositories they reach),
 * and runs the server-side OAuth step of linking an account. It owns no table
 * and needs nothing from other modules. Settings are read once from the
 * environment and are `null` where the App is not set up, which is how the
 * rest of the app knows to hide GitHub.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { client } = services();
 * const token = await client.userToken(code);
 * const identity = await client.identify(token);
 * ```
 */

export { GithubApiClient, GitHubOAuthClient } from './service';
export { GitHubSettings } from './model';
export type {
  GitHubConfig,
  GitHubEnv,
  GitHubIdentity,
  GitHubOAuthCredentials,
} from './model';
