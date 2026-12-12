/**
 * @packageDocumentation
 *
 * Reading a repository's `plumbline.yaml` from GitHub at a commit and working
 * out the rules a deployment is checked with: those in the file at the
 * deployed commit, or the defaults when there is no commit to read it at or
 * the file cannot be read (the rules then say so). The first of the file names
 * that exists wins, and a file longer than 32 KB is ignored.
 *
 * The module owns no tables and imports no other module: turning the file's
 * text into rules comes in through the `ConfigReader` port, which the
 * composition root satisfies with the config module. Other code imports it
 * only through this barrel and gets the instances from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { deploymentRules } = services();
 * const rules = await deploymentRules.rulesFor(api, {
 *   repo: 'acme/site',
 *   sha: 'abc123',
 *   environment: 'production',
 * });
 * ```
 */

export { DeploymentRulesReader, RepoConfigLoader } from './service';
export { CONFIG_MAX_BYTES } from './model';
export type { DeploymentRules, RuleTarget } from './model';
export type { ConfigReader } from './ports';
