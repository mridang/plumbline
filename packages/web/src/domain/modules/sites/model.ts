/**
 * @packageDocumentation
 *
 * The vocabulary of settling a repository's sites: where a site came from,
 * what is known about a repository's sites right now, and what settling
 * changed.
 */

/**
 * Where a site came from. Only `manual` is safe from pruning: the others
 * are dropped when the place they came from stops listing them.
 */
export type SiteSource = 'manual' | 'config' | 'deployment' | 'fallback';

/**
 * What found a site: the source, and for a deployment the environment that
 * reported it.
 */
export interface SiteOrigin {
  readonly source: SiteSource;
  readonly environment?: string | null;
}

/** A stored site, as far as settling needs to know it. */
export interface Site {
  readonly id: string;
  readonly host: string;
  readonly source: SiteSource;
  /** The environment that reported a `deployment` site; null for the others. */
  readonly environment: string | null;
}

/** What is known about a repository's sites right now. */
export interface KnownSites {
  /**
   * The hosts the repository's file declares, or null when the file could
   * not be read, in which case the sites it declared before are left alone.
   */
  readonly declared?: readonly string[] | null;
  /**
   * The hosts the Wrangler routes and the Website field suggest, or null
   * when they were not read, in which case the fallback sites found before
   * are left alone.
   */
  readonly fallback?: readonly string[] | null;
  /** The address a successful deployment of one environment just reported. */
  readonly deployed?: { readonly environment: string; readonly host: string };
}

/** What settling changed. */
export interface SiteChanges {
  /** Sites newly added. */
  readonly added: readonly string[];
  /** Sites dropped because their source no longer lists them. */
  readonly removed: readonly string[];
}

/** What settling one repository's sites left. */
export interface Settled {
  /** How many sites were newly added. */
  readonly added: number;
  /**
   * The hosts the repository is deployed on, even where the limit on a
   * person's domains kept a site off the dashboard.
   */
  readonly hosts: readonly string[];
}
