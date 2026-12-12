/**
 * @packageDocumentation
 *
 * What reading an installation produces: for each repository, the sites its
 * own file declares and the ones its Wrangler routes and Website field
 * suggest, and the cap on how many repositories one read covers.
 */

import type { Repo } from '@/lib/github';

/** The most repositories read per installation in one sync. */
export const MAX_REPOS = 300;

/** What reading one repository found. */
export interface Analysis {
  /** The repository's full name, `owner/name`. */
  readonly full_name: string;
  /** The branch the repository is deployed from. */
  readonly default_branch: string;
  /** The hosts the repository is deployed on. */
  readonly hosts: readonly string[];
  /**
   * The hosts the Wrangler routes and the Website field suggest; null when the
   * repository could not be read, so a GitHub hiccup cannot drop its sites.
   */
  readonly fallback: readonly string[] | null;
  /**
   * The hosts the repository's `plumbline.yaml` declares as sites; null when
   * the file could not be read (or the repository is a fork, whose file is the
   * upstream project's).
   */
  readonly declared: readonly string[] | null;
}

/** What reading one installation found. */
export interface InstallationReading {
  /** Every repository the installation lists, archived ones too. */
  readonly listed: readonly Repo[];
  /** What reading each repository that is not archived found. */
  readonly analysed: readonly Analysis[];
}
