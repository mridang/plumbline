/**
 * @packageDocumentation
 *
 * Matches the names of deployment environments against the patterns of
 * `plumbline.yaml` (`prd_*`, `pr-?`): `*` stands for any run of characters,
 * `?` for exactly one, and the match ignores case. The matcher is hand-written
 * and never builds a regular expression, so a pattern from a repository's file
 * can never be slow or invalid. The module owns no tables and needs nothing
 * from other modules; other code imports it only through this barrel and gets
 * the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { globs } = services();
 * globs.matches('prd_*', 'PRD_web');
 * globs.matchesAny(['production', 'prd_*'], 'staging');
 * ```
 */

export { GlobMatcher } from './service';
