/**
 * @packageDocumentation
 *
 * The badge a repository shows in its README: a small SVG that says how well
 * the repository's sites score on their last checks. The address of a badge
 * is signed, so only the address the app handed out serves it and scores
 * cannot be read by guessing repository names.
 *
 * Other code imports this module only through this barrel and gets the
 * instance from `services()`; no other module imports it. The module asks
 * for the standing of a repository's sites through the `SiteStandings` port,
 * which `src/domain/services.ts` fills in.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { badges } = services();
 * const path = await badges.path('owner/repo');
 * const svg = badges.image(await badges.repository.sitesOfRepo('owner/repo'));
 * ```
 */

export { BadgeService, BadgeSigner } from './service';
export type { ScoredSite, ScoredState } from './model';
export type { SiteStandings } from './ports';
