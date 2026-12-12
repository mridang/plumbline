/**
 * @packageDocumentation
 *
 * Applies the level of a rule to what its check found, and fingerprints a set
 * of levels. `off` drops the findings, `warn` and `error` set the severity of
 * all of them, and `on` keeps each finding's own severity, except that a check
 * of the experimental tier never reports more than a warning under `on`. The
 * fingerprint is the same for the same levels whatever order they were set in,
 * so two runs can tell whether they applied the same rules.
 *
 * The module owns no tables and imports no other module: the catalogue's tiers
 * come in through a port. Other code imports it only through this barrel and
 * gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { levels } = services();
 * const reported = levels.applyLevels(checks, new Map([['seo-viewport', 'warn']]));
 * const fingerprint = await levels.fingerprintOf(new Map([['seo-viewport', 'warn']]));
 * ```
 */

export { RuleEngine } from './service';
export type { CheckResult, Finding, Level } from './model';
export type { CheckTiers } from './ports';
