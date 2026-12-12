/**
 * @packageDocumentation
 *
 * How a site stands, from the columns the last checks left on its `domains`
 * row: whether a check is under way, whether it answered and what it found.
 */

/** A check that began longer ago than this is taken to have died, in milliseconds. */
export const STALE_CHECK_MS = 5 * 60 * 1000;

/** What a check found, without the findings. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/** How a site stands. */
export type SiteState =
  'running' | 'unchecked' | 'unreachable' | 'failing' | 'warning' | 'ok';

/** Works out the standing of a site from its row. */
export class SiteStanding {
  /** How a site stands, from what is stored about it. */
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
