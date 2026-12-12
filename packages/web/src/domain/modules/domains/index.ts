/**
 * @packageDocumentation
 *
 * The domains of a person as the API shows them: reading and checking what a
 * client sends, finding the domain a request names and the paths of one.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 * const domain = await services().domains.repository.getDomain(userId, id);
 * ```
 */

export { DomainsService } from './service';
export type { Parsed } from './service';
export { MAX_DOMAINS } from './repository';
export type { Domain, DomainRepository, SiteSource } from './repository';
export { STALE_CHECK_MS, SiteStanding } from './standing';
export type { Counts, SiteState } from './standing';
export type {
  AddressRead,
  AddressReader,
  CheckSelection,
  Selection,
} from './ports';
export { SiteReconciler } from './reconciler';
export type { KnownSites, SiteChanges, Settled } from './reconciler';
