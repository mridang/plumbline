/**
 * @packageDocumentation
 *
 * The domains of a person: the sites they keep an eye on, which checks they
 * chose for each, how each stands after its last check, and the API's way of
 * reading and checking what a client sends about them. Every stored query is
 * scoped by the owner, so nobody reaches another person's domain by guessing
 * its id.
 *
 * The module owns the `domains` table. Which sites a repository should have
 * is the sites module's job; the check catalogue and the reading of a typed
 * address come in through the `CheckSelection` and `AddressReader` ports.
 * Other code imports the module only through this barrel and gets the
 * instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { domains } = services();
 * const domain = await domains.ownedDomain(userId, id);
 * const body = domains.domainResource(domain);
 * ```
 */

export { DomainsService } from './service';
export { MAX_DOMAINS, STALE_CHECK_MS, SiteStanding } from './model';
export type {
  Counts,
  Domain,
  DomainResource,
  Parsed,
  SiteOrigin,
  SiteSource,
  SiteState,
} from './model';
export type { DomainRepository } from './repository';
export type {
  AddressRead,
  AddressReader,
  CheckSelection,
  Selection,
} from './ports';
