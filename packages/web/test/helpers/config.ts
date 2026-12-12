import { ruleSetsOf } from '@/domain/modules/config';
import { configCatalogue } from '@/domain/services';

/** The rule sets of the catalogue the app ships with, by name. */
export const RULE_SETS = ruleSetsOf(configCatalogue);

export { configCatalogue } from '@/domain/services';
