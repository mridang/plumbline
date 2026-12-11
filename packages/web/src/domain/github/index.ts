/**
 * @packageDocumentation
 *
 * The GitHub App of the app: the API client, the link between a person's
 * Google and GitHub accounts, reading repositories into sites, finding where
 * a repository is deployed, and the webhook deliveries.
 */

export { GithubService } from './service';
export { GITHUB_PATH, GITHUB_STATE_COOKIE } from './app';
export type { Delivery } from './sync/detector';
export type { GitHubWebhookCall } from './delivery';
export { DeploymentDetector } from './sync/detector';
export { SiteReconciler } from './sync/reconciler';
export { GithubApiClient } from './api-client';
export type { AnalysedRepo, GithubRepository } from './repositories/links';
export type { DisabledRepository } from './repositories/disabled';
export type { DeployGapRepository } from './repositories/deploy-gaps';
export { readGitHubConfig } from './config';
export type { GitHubConfig, GitHubEnv } from './config';
export { GitHubOAuthClient } from './oauth/client';
export type { GitHubOAuthCredentials } from './oauth/client';
