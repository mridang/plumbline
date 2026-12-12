/**
 * @packageDocumentation
 *
 * What the app remembers of the GitHub issues it opened: for each check of
 * each host, the issue that tracks it and what became of it, and the
 * short history of an issue of a site that the pages list. These are the
 * shapes the repositories return and the constants that bound them.
 */

/**
 * What became of the issue of a check: open, closed by the app (the problem is
 * gone or the rules no longer ask for the check), closed by a person while the
 * problem was still there, or claimed by a delivery that is opening it.
 */
export type IssueState = 'open' | 'fixed' | 'dismissed' | 'opening';

/** The issue that tracks one check of one host, when one was opened. */
export interface StoredIssue {
  readonly number: number;
  readonly state: IssueState;
  /** A fingerprint of the problems it last reported. */
  readonly signature: string;
  /** How often the app reopened it after a person closed it. */
  readonly reopens: number;
}

/** A stored issue with the host and the check it is about. */
export interface IssueOfCheck extends StoredIssue {
  readonly host: string;
  readonly check: string;
}

/** How long a claim to open an issue holds, in milliseconds, before a delivery that died is forgotten. */
export const CLAIM_MS = 2 * 60 * 1000;

/**
 * How an issue stands: open, closed by the app, closed by a person, gone from
 * GitHub, or replaced (an issue of the old kind, one per site, closed when the
 * site got one issue per check).
 */
export type IssueHistoryState =
  'open' | 'fixed' | 'dismissed' | 'deleted' | 'replaced';

/** One issue of a site. */
export interface IssueRef {
  readonly number: number;
  readonly state: 'open' | 'fixed' | 'dismissed';
  /** When the app opened it (RFC 3339). */
  readonly opened_at: string;
  /** The ids of the checks it reports: the one check it tracks. */
  readonly checks: readonly string[];
}

/** The most issues of one site that are listed. */
export const ISSUES_LISTED = 50;
