/**
 * @packageDocumentation
 *
 * What the issues module reads of a run, in its own words: the findings, how a
 * preview compares with its live site and the levels the rules set. The shapes
 * match what the reports and config modules hold, so a value of theirs fits
 * here without this module importing them.
 */

/** One thing a run found. */
export interface StoredFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** How a preview's findings stand against the live site it is a copy of. */
export interface Comparison {
  /** The host of the live site compared with. */
  readonly host: string;
  /** Found on the preview and not on the live site: what the change brought. */
  readonly added: readonly StoredFinding[];
  /** Found on both: not the change's doing. */
  readonly existing: readonly StoredFinding[];
  /** Found on the live site and not on the preview: what the change fixed. */
  readonly fixed: readonly StoredFinding[];
  /** Found by a check the live site's rules do not run, so there is nothing to compare with. */
  readonly uncompared: readonly StoredFinding[];
}

/** How a rule reports. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** Which findings open an issue on production. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** A kind of deployment: the live site, or a preview of a branch. */
export type Environment = 'production' | 'preview';

/** The part of a webhook delivery that says what a person did to an issue. */
export interface IssueDelivery {
  readonly action?: string;
  readonly repository?: { readonly full_name?: string };
  /** The issue the delivery is about. */
  readonly issue?: { readonly number?: number };
  /** Who did it. */
  readonly sender?: { readonly login?: string };
}
