/**
 * @packageDocumentation
 *
 * The vocabulary of the badge: how a site stands as far as the badge cares,
 * and what a lost point costs. Nothing here does any work; the rules that
 * turn these into a score live in `service.ts`.
 */

/**
 * How a site stands, as far as the badge tells. `running` and `unchecked`
 * mean there is no result yet; `unreachable` means the last scan could not
 * fetch the page; the rest follow the worst finding of the last scan.
 */
export type ScoredState =
  'running' | 'unchecked' | 'unreachable' | 'failing' | 'warning' | 'ok';

/**
 * What the badge needs to know about one site: its state and how many
 * errors and warnings the last scan found. Hints are advice only and are
 * not carried here, because they never cost points.
 */
export interface ScoredSite {
  readonly state: ScoredState;
  readonly errors: number;
  readonly warnings: number;
}

/** Points a site loses for each error its last scan found. */
export const ERROR_COST = 15;

/** Points a site loses for each warning its last scan found. */
export const WARNING_COST = 5;

/** How many hex digits of the HMAC the badge address carries, short enough for a README. */
export const SIGNATURE_LENGTH = 20;
