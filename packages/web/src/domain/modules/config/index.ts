/**
 * @packageDocumentation
 *
 * The config module: a repository's `plumbline.yaml`. It reads the file from
 * GitHub, parses it leniently (a mistake is a problem to report, the rest is
 * still used), works out the rules a site is judged by from the rule sets and
 * the file's own rules, applies a rule's level to what a check found, matches
 * environment names with globs, and builds the JSON Schema of the file. It owns
 * no tables and imports no other module: the catalogue of checks, host-name
 * reading and the package registries come in through ports.
 *
 * @example
 * ```ts
 * const config = new ConfigService({ hosts, registries, catalogue });
 * const { loaded } = await config.loader.loadConfig(api, 'acme/site', 'main');
 * const rules = config.parser.resolveRules(loaded, 'production');
 * ```
 */

export { ConfigService } from './service';
export type { ConfigDependencies } from './service';
export { DeploymentRulesReader } from './deployment-rules';
export type { DeploymentRules, RuleTarget } from './deployment-rules';
export { GlobMatcher } from './globs';
export { RepoConfigLoader, CONFIG_MAX_BYTES } from './loader';
export { RuleEngine, RuleSetBuilder } from './rules';
export type { Level } from './rules';
export { SuiteConfig } from './parser';
export type {
  Environment,
  IssueLevel,
  LoadedConfig,
  ResolvedRules,
} from './parser';
export { SiteAddressParser } from './addresses';
export { SCHEMA_PATH, ConfigSchema } from './json-schema';
export type { CheckResult, Finding } from './model';
export type {
  Catalogue,
  CatalogueCheck,
  CatalogueRuleSet,
  HostParser,
  HostReading,
  RegistryHosts,
} from './ports';
