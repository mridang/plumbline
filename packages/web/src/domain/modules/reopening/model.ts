/**
 * @packageDocumentation
 *
 * What reopening an issue works with: the stored issue a person closed, the
 * input that names it, and the limit on how often the app reopens it. The
 * store, the words of the comments and the place to comment come in through
 * ports.
 */

/** What became of the issue of a check. */
export type IssueState = 'open' | 'fixed' | 'dismissed' | 'opening';

/** The issue that tracks one check of one host. */
export interface StoredIssue {
  /** The number of the issue on GitHub. */
  readonly number: number;
  /** What became of it. */
  readonly state: IssueState;
  /** A fingerprint of the problems it last reported. */
  readonly signature: string;
  /** How often the app reopened it after a person closed it. */
  readonly reopens: number;
}

/** The issue a person closed, to reopen while its problem is still there. */
export interface ReopenInput {
  /** The repository. */
  readonly repo: string;
  /** The host the issue is about. */
  readonly host: string;
  /** The check the issue is about. */
  readonly check: string;
  /** The stored issue. */
  readonly issue: Readonly<StoredIssue>;
}

/** The number of times the app reopens an issue a person closed, before it leaves it closed. */
export const MAX_REOPENS = 3;
