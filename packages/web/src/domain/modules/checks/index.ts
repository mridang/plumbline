/**
 * @packageDocumentation
 *
 * The catalogue of checks and how the site browses it: every check with its
 * section, tags, tier, target and control; the rule sets worked out from
 * them; the lookups that turn a name or a stored choice into checks; and
 * the filters and addresses of the rules pages.
 *
 * The data is generated from the hints package at build time, so a check
 * added there shows up here with no change. The module needs nothing from
 * other modules. Other code imports it only through this barrel.
 *
 * @example
 * ```ts
 * import { CheckCatalogue, RuleSets } from '@/domain/modules/checks';
 *
 * const check = new CheckCatalogue().findCheck('csp-header');
 * const set = new RuleSets().findRuleSet('plumbline:recommended');
 * ```
 */

export { CheckBrowser, CheckCatalogue, GROUPS, RuleSets } from './service';
export {
  CHECKS,
  CONTROL_INFO,
  DISPLAY_GROUPS,
  INTRO,
  OVERVIEW_PATH,
  PROFILES,
  RULE_SET_DEFS,
  SECTIONS,
  SET_INFOS,
  TAGS,
  TIERS,
} from './model';
export type { Check, SearchParams, Section, Tier, View } from './model';
