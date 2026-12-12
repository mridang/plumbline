/**
 * @packageDocumentation
 *
 * What the badge needs from outside its module: a way to learn how the sites
 * of a repository stand. `src/domain/services.ts` supplies it from the
 * domains module, so the badge never imports another module.
 */

import type { ScoredSite } from './model';

/**
 * Tells how each site of a repository stands. The badge asks for it each
 * time the image is drawn, so an implementation should answer from stored
 * results and not start a scan.
 */
export interface SiteStandings {
  /**
   * The sites of a repository, each with how it stands.
   *
   * @param repo - the repository, as `owner/name`
   * @param now - the time to judge staleness by, in milliseconds; defaults to the present
   * @returns one entry for every site the repository deploys
   */
  sitesOfRepo(repo: string, now?: number): Promise<ScoredSite[]>;
}
