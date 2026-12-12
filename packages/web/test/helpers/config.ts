import { RuleSetBuilder } from '@/domain/modules/config';
import { configCatalogue } from '@/domain/services';

const ruleSetBuilder = new RuleSetBuilder();

/** The rule sets of the catalogue the app ships with, by name. */
export const RULE_SETS = ruleSetBuilder.ruleSetsOf(configCatalogue);

export { configCatalogue } from '@/domain/services';
