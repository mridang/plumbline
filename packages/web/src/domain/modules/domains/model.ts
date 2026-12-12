/**
 * @packageDocumentation
 *
 * What a domain is, as the rest of the app and the API see it: the stored
 * record, where a site came from, how a site stands after its last checks,
 * and the rule that works the standing out from the columns a check leaves
 * on the row.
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

/**
 * A domain with its chosen checks read out of the JSON column. What the last
 * server check found is not part of it; that is the dashboard's business.
 */
export interface Domain {
  readonly id: string;
  readonly user_id: number;
  readonly host: string;
  /** The ids of the checks chosen for the domain, or null for every check. */
  readonly checks: readonly string[] | null;
  /** `owner/name` of the repository the domain was found in; null when added by hand. */
  readonly repo: string | null;
  /** Where the site came from; only a `manual` site is never dropped by a sync. */
  readonly source: SiteSource;
  /** The environment that reported a `deployment` site; null for the others. */
  readonly environment: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

/** How many domains one person may keep. */
export const MAX_DOMAINS = 50;

/**
 * A check that began longer ago than this is taken to have died, in
 * milliseconds, so a site never shows as checking for ever.
 */
export const STALE_CHECK_MS = 5 * 60 * 1000;

/** What a check found, as three counts and without the findings themselves. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/**
 * How a site stands: `running` while a check is under way, `unchecked`
 * before the first, `unreachable` when it did not answer, then `failing`,
 * `warning` or `ok` by the worst thing the last check found.
 */
export type SiteState =
  'running' | 'unchecked' | 'unreachable' | 'failing' | 'warning' | 'ok';

/** A domain as the API shows it. */
export interface DomainResource {
  readonly id: string;
  /** The host name, such as `example.com`. */
  readonly host: string;
  /** Whether every check runs, so `checks` lists them all, including ones added later. */
  readonly all_checks: boolean;
  /** The ids of the checks that run for the domain. */
  readonly checks: readonly string[];
  readonly created_at: string;
  readonly updated_at: string;
}

/** What checking an input came to: the value, or what was wrong with it. */
export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Works out how a site stands from the columns the last checks left on its
 * `domains` row: whether a check is under way, whether the site answered and
 * what the check found.
 */
export class SiteStanding {
  /**
   * How a site stands.
   *
   * @param row - the columns of the site's row that matter
   * @param now - the present, in milliseconds, to tell a running check from a dead one
   * @returns the site's state
   */
  public stateOf(
    row: Readonly<{
      checking_since: string | null;
      errors: number | null;
      warnings: number | null;
      reachable: number;
    }>,
    now: number,
  ): SiteState {
    if (
      row.checking_since !== null &&
      now - Date.parse(row.checking_since) < STALE_CHECK_MS
    ) {
      return 'running';
    }
    if (row.errors === null) {
      return row.reachable === 0 ? 'unreachable' : 'unchecked';
    }
    if (row.reachable === 0) {
      return 'unreachable';
    }
    if (row.errors > 0) {
      return 'failing';
    }
    return (row.warnings ?? 0) > 0 ? 'warning' : 'ok';
  }
}
