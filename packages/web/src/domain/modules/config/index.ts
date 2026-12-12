/**
 * @packageDocumentation
 *
 * The `plumbline.yaml` of a repository: reading it leniently (a mistake is a
 * problem to report, the rest is still used) and working out the rules a site
 * is judged by from the rule sets and the file's own rules, for the live site
 * or for a preview. The module owns no tables and imports no other module: the
 * catalogue of checks and rule sets, and the reader that tells which addresses
 * can be a site, come in through ports.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { config } = services();
 * const loaded = config.parseConfig(text, 'plumbline.yaml');
 * const rules = config.resolveRules(loaded, 'production');
 * ```
 */

export { SuiteConfig, RuleSetBuilder } from './service';
export {
  CONFIG_FILES,
  ConfigModel,
  DEFAULT_RULE_SET,
  DeploymentsModel,
  ENVIRONMENTS,
  OverlayModel,
} from './model';
export type {
  Environment,
  IssueLevel,
  Level,
  LoadedConfig,
  ResolvedRules,
  RuleSet,
} from './model';
export type {
  AddressReader,
  Catalogue,
  CatalogueCheck,
  CatalogueRuleSet,
} from './ports';
