/**
 * @packageDocumentation
 *
 * The GitHub clients: the OAuth client for signing people in, the App client for
 * acting as the app, and the REST client. Each lives in its own folder and can be
 * used alone.
 */

export { GitHubOAuthClient } from './auth';
export { GitHubAppClient } from './app';
export {
  AccessiblePageSchema,
  GitHubClient,
  GitHubError,
  InstallationsPageSchema,
  TooLargeError,
} from './api';
export type { Repo } from './api';
