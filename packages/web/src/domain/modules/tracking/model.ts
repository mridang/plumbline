/**
 * @packageDocumentation
 *
 * What tracking an issue works with: the label the app puts on its issues, the
 * limit on reopening, the findings of a check, the budget of new issues a run
 * may open, the stored issue of a check, and the text written for an issue.
 * The shapes of the run and of the store are declared here as this module
 * reads them. The store, the words and the fingerprint come in through ports.
 */

import type { GitHubClient } from '@/lib/github';

/** The label put on the issues the app opens. */
export const ISSUE_LABEL = 'plumbline';

/** The number of times the app reopens an issue a person closed, before it leaves it closed. */
export const MAX_REOPENS = 3;

/** One problem a check found. */
export interface StoredFinding {
  /** The id of the hint that found it. */
  readonly id: string;
  /** How serious it is. */
  readonly severity: 'error' | 'warning' | 'hint';
  /** What is wrong. */
  readonly message: string;
}

/** What became of the issue of a check. */
export type IssueState = 'open' | 'fixed' | 'dismissed' | 'opening';

/** The issue that tracks one check of one host. */
export interface StoredIssue {
  /** The number of the issue on GitHub. */
  readonly number: number;
  /** What became of it. */
  readonly state: IssueState;
  /** A fingerprint of the problems it last reported; while it is opening, the time the claim was made. */
  readonly signature: string;
  /** How often the app reopened it after a person closed it. */
  readonly reopens: number;
}

/** What tracking did about the issue of a check. */
export type SyncAction = 'opened' | 'updated' | 'reopened' | 'none';

/** How many new issues a run may still open, shared by the sites of a repository. */
export interface IssueBudget {
  /** Issues that may still be opened. */
  remaining: number;
  /** The number of the issue opened last, to say on it that more will follow. */
  last?: number;
  /** Problems that found no room. */
  deferred: number;
}

/** What tracking needs to know about the run that reports a check. */
export interface SyncedReport {
  /** The address that was checked. */
  readonly url: string;
  /** The commit the run was made on, or null. */
  readonly sha: string | null;
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** What was wrong with the rules themselves. */
  readonly problems?: readonly string[];
  /** Where the app shows the repository's results. */
  readonly pageUrl?: string;
}

/** What tracking needs to know besides the issue of a check. */
export interface SyncContext {
  /** The GitHub client of the installation. */
  readonly api: GitHubClient;
  /** The repository. */
  readonly repo: string;
  /** The host the issue is about. */
  readonly host: string;
  /** Where the change came in, looked up when first asked for. */
  readonly origin: () => Promise<string>;
  /** Waits between two writes to GitHub. */
  readonly pause: () => Promise<void>;
}

/** What the issue of one check is written from. */
export interface CheckIssueInput {
  /** The repository. */
  readonly repo: string;
  /** The host the issue is about. */
  readonly host: string;
  /** The address that was checked. */
  readonly url: string;
  /** The commit the run was made on, or null. */
  readonly sha: string | null;
  /** The check's id. */
  readonly check: string;
  /** The problems the check found. */
  readonly findings: readonly StoredFinding[];
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** What was wrong with the rules themselves. */
  readonly problems?: readonly string[];
  /** Where the app shows the repository's results. */
  readonly pageUrl?: string;
}

/** The title and body of an issue. */
export interface CheckIssueText {
  /** The title. */
  readonly title: string;
  /** The body. */
  readonly body: string;
}
