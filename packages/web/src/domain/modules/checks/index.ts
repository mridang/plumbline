/**
 * @packageDocumentation
 *
 * The catalogue of checks and how the site browses it: the checks, their sections, tags, tiers and rule sets, the filters and paths of the checks pages, and the saved scan of a report.
 */

export {
  SECTIONS,
  TAGS,
  enabledChecks,
  expandSelection,
  findCheck,
  checksInGroup,
  isCheckId,
  isGroup,
  CHECKS,
  GROUPS,
  applyChoice,
  checksPerSection,
  DISPLAY_GROUPS,
  PROFILES,
  SET_INFOS,
  INTRO,
  CONTROL_INFO,
  TIERS,
} from './catalogue';
export { RULE_SET_DEFS, findRuleSet } from './sets';
export type { Tier, Section, Check } from './catalogue';
export {
  OVERVIEW_PATH,
  areaPath,
  setPath,
  formatMonth,
  queryOf,
  selectorsFor,
  tagPath,
  topicTags,
  byArea,
  bySubsection,
  filterRules,
  rulesOfArea,
  rulesOfSet,
  tierCounts,
  yamlFor,
  parseView,
  setOfSegments,
  rulesOfTag,
} from './browse';
export { STOCK_HINTS } from './stock';
export type { View, SearchParams } from './browse';
export type { StockStatus } from './stock';
export { savedScan } from '../../views/github/saved-scan';
