/**
 * @packageDocumentation
 *
 * The data the issue texts are written from: what one check found on one
 * site, the text GitHub is given, and why an issue was closed. These are plain
 * types, so the callers that pass them in need no other module's types.
 */

/** One thing a run found. */
export interface StoredFinding {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'hint';
  readonly message: string;
}

/** The most findings written into the issue of one check; the rest are counted. */
export const MAX_ISSUE_FINDINGS = 10;

/** What is needed to write the issue of one check. */
export interface CheckIssueInput {
  readonly repo: string;
  readonly host: string;
  readonly url: string;
  readonly sha: string | null;
  /** The check's id. */
  readonly check: string;
  /** What it found, at the level that opens an issue. */
  readonly findings: readonly StoredFinding[];
  readonly source: string | null;
  /** What is wrong with the configuration file, one sentence each. */
  readonly problems?: readonly string[];
  /** Where the app shows the repository's results, when known. */
  readonly pageUrl?: string;
}

/** What GitHub is given for the issue of a check. */
export interface CheckIssueText {
  readonly title: string;
  readonly body: string;
}

/** Why the app closed an issue on its own. */
export type CloseReason =
  /** The check no longer finds the problem. */
  | 'fixed'
  /** The rules turned the check off. */
  | 'off'
  /** The rules still run the check, but what it finds no longer opens an issue. */
  | 'level'
  /** The check is not in the catalogue any more. */
  | 'removed'
  /** The site is no longer deployed by the repository. */
  | 'undeployed'
  /** Checks for the whole repository were turned off. */
  | 'disabled'
  /** The repository's own `plumbline.yaml` turned checks off (`enabled: false`). */
  | 'config';

/** The most findings listed in a comment before the rest are counted. */
export const MAX_LISTED = 40;

/** How many findings the summary of an issue lists. */
export const SUMMARY_LISTED = 5;

/** How severe each severity is, lowest number first, for sorting findings. */
export const RANK: Readonly<Record<StoredFinding['severity'], number>> = {
  error: 0,
  warning: 1,
  hint: 2,
};
