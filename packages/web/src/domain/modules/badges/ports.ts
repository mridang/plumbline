/**
 * @packageDocumentation
 *
 * What the badge needs from outside: how the sites of a repository stand.
 */

import type { ScoredSite } from './scorer';

/** Tells how each site of a repository stands. */
export interface SiteStandings {
  /** The sites of a repository, with how each stands. */
  sitesOfRepo(repo: string, now?: number): Promise<ScoredSite[]>;
}
