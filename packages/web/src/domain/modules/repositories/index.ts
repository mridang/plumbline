/**
 * @packageDocumentation
 *
 * Repositories as such: the switch that turns a repository's checks off (and
 * the repository's own `plumbline.yaml` doing the same), the environments whose
 * deployment named no address, and which repositories each person may see. It
 * owns `disabled_repos`, `config_disabled_repos`, `deploy_url_gaps` and
 * `user_repositories`, and imports no other module: who owns an installation
 * and how a repository's sites stop showing as checking come in through ports.
 *
 * @example
 * ```ts
 * const repositories = new RepositoriesService(db, owners, sites);
 * await repositories.disabled.disableRepo(userId, 'acme/site');
 * ```
 */

export { RepositoriesService } from './service';
export { ACCESS_TTL_MS, MAX_REPOSITORIES, AccessWindow } from './access';
export type { AccessRepository } from './access';
export type { DisabledRepository } from './disabled';
export type { DeployGapRepository } from './gaps';
export type { RepoOwners, SiteChecking } from './ports';
