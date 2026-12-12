/**
 * @packageDocumentation
 *
 * What settling a repository's sites needs from outside: a store of the
 * person's sites. `src/domain/services.ts` fills it in from the domains
 * module, which owns the table, so this module imports no other.
 */

import type { Site, SiteOrigin } from './model';

/** The person's stored sites, which settling reads and changes. */
export interface SiteStore {
  /** How many sites one person may keep. */
  readonly maxSites: number;
  /**
   * How many sites the person keeps.
   *
   * @param userId - the owner's id
   * @returns the count
   */
  countSites(userId: number): Promise<number>;
  /**
   * One of the person's sites by host.
   *
   * @param userId - the owner's id
   * @param host - the host name
   * @returns the site, or undefined
   */
  findSiteByHost(userId: number, host: string): Promise<Site | undefined>;
  /**
   * The person's sites that were found in a repository.
   *
   * @param userId - the owner's id
   * @param repo - the repository, as `owner/name`
   * @returns its sites
   */
  listSitesOfRepo(userId: number, repo: string): Promise<Site[]>;
  /**
   * Add a site, or find the one the person already has for that host.
   *
   * @param userId - the owner's id
   * @param host - the host name
   * @param repo - the repository it was found in
   * @param origin - what found it
   * @returns whether the site was newly created
   */
  addSite(
    userId: number,
    host: string,
    repo: string,
    origin: SiteOrigin,
  ): Promise<{ readonly created: boolean }>;
  /**
   * Remove some of the person's sites.
   *
   * @param userId - the owner's id
   * @param ids - the ids of the sites to remove
   * @returns how many were removed
   */
  deleteSites(userId: number, ids: readonly string[]): Promise<number>;
}
