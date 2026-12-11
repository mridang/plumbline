/**
 * @packageDocumentation
 *
 * The domains of a person as the API shows them: reading and checking what a
 * client sends, finding the domain a request names and the paths of one.
 */

export { DomainsService } from './service';
export type { Parsed } from './service';
export { MAX_DOMAINS } from './repository';
export type { Domain, DomainRepository, SiteSource } from './repository';
