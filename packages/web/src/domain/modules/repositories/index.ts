/**
 * @packageDocumentation
 *
 * Repositories as such: the switch that turns a repository's checks off (and
 * the repository's own `plumbline.yaml` doing the same) and the environments
 * whose deployment named no address. It owns `disabled_repos`,
 * `config_disabled_repos` and `deploy_url_gaps`, and imports no other module:
 * who owns an installation and how a repository's sites stop showing as
 * checking come in through ports.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { repositories } = services();
 * await repositories.disabled.disableRepo(userId, 'acme/site');
 * const off = await repositories.disabled.isRepoDisabled('acme/site');
 * ```
 */

export { RepositoriesService } from './service';
export type { DeployGapRepository, DisabledRepository } from './repository';
export type { RepoOwners, SiteChecking } from './ports';
