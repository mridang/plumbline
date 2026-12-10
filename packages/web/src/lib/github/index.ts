/**
 * @packageDocumentation
 *
 * Everything GitHub-specific. `client/` holds the clients: the OAuth client for
 * signing people in, the App client for acting as the app, and the REST client.
 * `webhook/` holds the controller of the endpoint GitHub sends deliveries to.
 * They share nothing but this folder, so each can be used alone.
 */

export {
  AccessiblePageSchema,
  GitHubAppClient,
  GitHubClient,
  GitHubError,
  GitHubOAuthClient,
  InstallationsPageSchema,
  TooLargeError,
} from './client';
export type { Repo } from './client';
export { GitHubWebhook } from './webhook';
export type { GitHubWebhookCall } from './webhook';
export { readGitHubConfig } from './config';
export type { GitHubConfig } from './config';
