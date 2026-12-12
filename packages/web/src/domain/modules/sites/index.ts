/**
 * @packageDocumentation
 *
 * Which sites a repository has, and where each came from. Four places can
 * name a site (a person, a deployment, the repository's file, and the
 * Wrangler routes or Website field) and they are not equal; this module
 * brings a person's stored sites in line with what those sources say now,
 * adding what they name and dropping what they no longer list, and tells
 * which hosts a repository is deployed on.
 *
 * The module owns no table. It reads and changes the person's sites through
 * the `SiteStore` port, which `src/domain/services.ts` fills in from the
 * domains module. Other code imports it only through this barrel and gets
 * the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { sites } = services();
 * const { added, hosts } = await sites.settle(userId, 'acme/site', {
 *   declared: ['www.example.com'],
 * });
 * ```
 */

export { SitesService } from './service';
export type { KnownSites } from './model';
export type { SiteStore } from './ports';
