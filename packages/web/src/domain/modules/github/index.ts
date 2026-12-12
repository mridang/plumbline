/**
 * @packageDocumentation
 *
 * The GitHub App of the app: the API client, the link between a person's
 * Google and GitHub accounts, reading repositories into sites, finding where
 * a repository is deployed, and the webhook deliveries.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 * const link = await services().github.links.getLink(userId);
 * ```
 */

export { GithubService } from './service';
export { GITHUB_PATH, GITHUB_STATE_COOKIE } from './app';
export type { Delivery } from './sync/detector';
export type { GitHubWebhookCall } from './delivery';
export { DeploymentDetector } from './sync/detector';
export { GithubApiClient } from './api-client';
export { DeploymentClassifier } from './deployment';
export type { Deployment, DeploymentStatus } from './deployment';
export { MAX_REPOS } from './sync/sync';
export type { Analysis, InstallationReading } from './sync/sync';
export type {
  ConfigReader,
  DeploymentJob,
  DeploymentJobs,
  HostReader,
  InstallationReads,
  IssueEvents,
} from './ports';
export type { AnalysedRepo, GithubRepository } from './repositories/links';
export type { RepoSwitches } from './ports';
export { readGitHubConfig } from './config';
export type { GitHubConfig, GitHubEnv } from './config';
export { GitHubOAuthClient } from './oauth/client';
export type { GitHubOAuthCredentials } from './oauth/client';
