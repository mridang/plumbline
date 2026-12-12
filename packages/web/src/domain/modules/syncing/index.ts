/**
 * @packageDocumentation
 *
 * Reading an installation of the GitHub App. It lists the repositories an
 * installation can see, skips the archived ones, and for each of the rest
 * finds the sites the repository's own `plumbline.yaml` declares and the ones
 * its Wrangler routes and website field suggest, a few repositories at a time
 * and at most {@link MAX_REPOS} per installation. A repository that cannot be
 * read right now is reported as unread, never as having no sites, so a GitHub
 * hiccup cannot drop its domains. Settling those hosts as a person's domains
 * is the work of the `sync-repository-deployments` workflow. It owns no table
 * and imports no other module.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { listed, analysed } = await services().syncing.analyseInstallation(api);
 * ```
 */

export { GithubSyncService } from './service';
export { MAX_REPOS } from './model';
export type { Analysis, InstallationReading } from './model';
export type { ConfigReader, DeploymentFinder, RepoFiles } from './ports';
