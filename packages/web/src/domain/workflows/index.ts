/**
 * @packageDocumentation
 *
 * Business actions and read models that reach across modules. Views and entry
 * points import from here; modules never do.
 *
 * Each workflow is one class with one public method, built in
 * `src/domain/services.ts` from module services; they hold no query. Callers
 * reach them through `services()`.
 *
 * @example
 * ```ts
 * const sites = await services().siteOverview.of(user.id);
 * ```
 */

export { EraseAccountData } from './erase-account-data';
export { SiteOverview } from './read-site-overview';
export type { RepoStatus, SiteStatus } from './read-site-overview';
export { FindDisabledRepos } from './find-disabled-repos';
export { FindDueSites } from './find-due-sites';
export { FindVisibleRepo } from './find-visible-repo';
export type { DisabledRepos } from './find-disabled-repos';
export type { DueSite } from './find-due-sites';
export { ApplyIssueEvent } from './apply-issue-event';
export { CheckPreview } from './check-preview';
export { CheckSites, MAX_SITES } from './check-sites';
export type { Deps, RunDeps, SiteOutcome } from './check-sites';
export { CollectScanRun } from './collect-scan-run';
export { HandleDeployment } from './handle-deployment';
export { LinkGithubAccount } from './link-github-account';
export { PauseRepository } from './pause-repository';
export type { PauseDeps } from './pause-repository';
export { PublishCheckIssues } from './publish-check-issue';
export { RunQueuedScan } from './run-queued-scan';
export type { QueuedScanWork } from './run-queued-scan';
export { SyncAccountRepositories } from './sync-account-repositories';
export type { SyncAllResult } from './sync-account-repositories';
export { SyncInstallation } from './sync-installation';
export { SyncRepositoryDeployments } from './sync-repository-deployments';
export type { SyncResult } from './sync-repository-deployments';
