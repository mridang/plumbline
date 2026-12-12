/**
 * @packageDocumentation
 *
 * What the following module reads: the parts of an `issues` delivery from
 * GitHub that say what a person did to an issue the app opened, and the
 * shape of the stored issue it acts on.
 */

/** The parts of an `issues` delivery the issue events read. */
export interface IssueDelivery {
  /** What the person did: `closed`, `reopened`, `deleted`, and so on. */
  readonly action?: string;
  /** The repository the issue is in. */
  readonly repository?: { readonly full_name?: string };
  /** The issue. */
  readonly issue?: { readonly number?: number };
  /** Who did it. */
  readonly sender?: { readonly login?: string };
}

/** What became of the issue of a check: open, closed by the app, closed by a person, or being opened. */
export type IssueState = 'open' | 'fixed' | 'dismissed' | 'opening';

/** The issue that tracks one check of one host. */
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

/** What closing the issues can be given in place of the real thing, for tests. */
export interface CloseDeps {
  /** The pause between two writes to GitHub. */
  readonly pause?: () => Promise<void>;
}
