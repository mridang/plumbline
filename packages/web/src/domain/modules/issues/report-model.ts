/**
 * @packageDocumentation
 *
 * What the texts of a run are written from, and the limits they keep to: the
 * report of one run, the input of an issue, and how an issue came to be closed.
 */

import type { Comparison, IssueLevel, StoredFinding } from './model';

/** The most findings written out in one summary; the rest are counted. */
export const MAX_LISTED = 40;

/** The most configuration problems written out, and the longest one; the rest are counted or cut. */
export const MAX_PROBLEMS = 20;
export const MAX_PROBLEM_LENGTH = 200;

/** The longest text sent to GitHub for an issue or a check run (it accepts 65,536 characters). */
export const MAX_TEXT = 60_000;

/** How the summary of a check run ends in GitHub's UI. */
export type Conclusion = 'success' | 'failure' | 'neutral';

/** How many findings there are of each severity. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

export const RANK: Readonly<Record<StoredFinding['severity'], number>> = {
  error: 0,
  warning: 1,
  hint: 2,
};

/** The most findings the summary of a check lists; the full list is in its text and in the report. */
export const SUMMARY_LISTED = 5;

/** The most findings written into the machine-readable block of a check. */
export const MAX_DATA = 100;

/** What a run reports about one site, for the text below. */
export interface RunReport {
  readonly url: string;
  readonly findings: readonly StoredFinding[];
  /** The configuration file the rules came from; null when there is none. */
  readonly source: string | null;
  readonly problems: readonly string[];
  /** Where the full report can be opened without signing in. */
  readonly reportUrl?: string;
  /** The same report as JSON. */
  readonly dataUrl?: string;
  /** How a preview's findings stand against the live site it is a copy of; none when there is no baseline. */
  readonly comparison?: Comparison;
}

/** What GitHub is given for a check run. */
export interface CheckRunOutput {
  readonly title: string;
  readonly summary: string;
  readonly text: string;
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
