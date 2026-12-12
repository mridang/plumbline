/**
 * @packageDocumentation
 *
 * A person's GitHub as the app keeps it: the account they connected, the
 * installations of the GitHub App they own, and the repositories read from
 * them with the hosts each is deployed on. It owns `github_links`,
 * `github_installations` and `github_repos`, every read is scoped to the
 * owner, and it validates the repository names the routes accept. Talking to
 * GitHub (the client module), reading deployments (detector), reading an
 * installation (syncing) and taking deliveries (webhooks) are separate
 * modules. This one imports none of them: it is given a port to the client.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { github } = services();
 * const link = await github.links.getLink(userId);
 * const repo = github.repoName('acme', 'site');
 * ```
 */

export { GithubService } from './service';
export { GITHUB_PATH, GITHUB_STATE_COOKIE } from './model';
export type { AnalysedRepo } from './model';
export type { GithubRepository } from './repository';
export type { AppConfig, GithubApi, GithubIdentity } from './ports';
