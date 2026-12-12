/**
 * @packageDocumentation
 *
 * The badge a repository shows in its README.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 * const image = await services().badges.path('owner/repo');
 * ```
 */

export { BadgeService } from './service';
export type { ScoredSite, ScoredState } from './scorer';
export type { SiteStandings } from './ports';
export { BadgeSigner } from './signer';
