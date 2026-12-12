/**
 * @packageDocumentation
 *
 * What putting a run on GitHub works with: the limits it keeps to, the report
 * of a run of a live site or of a preview, and what it did about each check.
 */

import type { GitHubClient } from '@/lib/github';
import type { RunReport } from './report-writer';
import type { IssueLevel, Level } from './model';

/** The label put on the issues the app opens. */
export const ISSUE_LABEL = 'plumbline';

/** The name the check run is shown under. */
export const CHECK_NAME = 'Plumbline';

/** The most issues one run opens, for all of a repository's sites together. */
export const MAX_NEW_ISSUES = 20;

/** How often the app reopens an issue a person closed while the problem is there, before it leaves it closed. */
export const MAX_REOPENS = 3;

/** The pause between two writes to GitHub, in milliseconds, so a burst of issues is not taken for abuse. */
export const WRITE_PAUSE_MS = 400;

/** What was done about the issue of a check. */
export type IssueAction = 'opened' | 'updated' | 'reopened' | 'closed' | 'none';

/** How many new issues a run may still open, shared by the sites of a repository. */
export interface IssueBudget {
  /** Issues that may still be opened. */
  remaining: number;
  /** The number of the issue opened last, to say on it that more will follow. */
  last?: number;
  /** Problems that found no room. */
  deferred: number;
}

/** A run of a live site, with what is needed to report it. */
export interface SiteReport extends RunReport {
  readonly repo: string;
  readonly host: string;
  readonly sha: string | null;
  /** Which findings open an issue. */
  readonly level: IssueLevel;
  /** The level of each rule the run applied; a check that is not in it is off. */
  readonly levels: ReadonlyMap<string, Level>;
  /** The checks that did not run this time (timed out): their issues are left as they are. */
  readonly notRun?: readonly string[];
  /** Where the app shows the repository's results, for the link in an issue. */
  readonly pageUrl?: string;
  /** Where the change came in, for a comment; looked up when not given. */
  readonly origin?: () => Promise<string>;
  /** How many new issues the run may open; a fresh budget when not given. */
  readonly budget?: IssueBudget;
  /** Waits between two writes to GitHub; no wait when not given. */
  readonly pause?: () => Promise<void>;
}

/** What a closing needs to know besides the issue. */
export interface CloseContext {
  readonly api: GitHubClient;
  readonly repo: string;
  readonly host: string;
  readonly sha: string | null;
  readonly source: string | null;
  readonly origin: () => Promise<string>;
  readonly pause: () => Promise<void>;
}

/** A run of a preview, with what is needed to report it. */
export interface PreviewReport extends RunReport {
  readonly repo: string;
  readonly sha: string;
  /** The id of the stored report; the check's own id for it. */
  readonly reportId?: string;
}
