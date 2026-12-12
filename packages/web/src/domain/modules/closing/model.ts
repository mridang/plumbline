/**
 * @packageDocumentation
 *
 * What closing an issue works with: why it is closed, what a closing needs to
 * know about the run that closes it, the stored issue it closes, the limit on
 * reopening, and the calls to GitHub that tell a gone issue from a refusal.
 * The shapes of the run and of the store are declared here as this module
 * reads them. The store, the words and the origin lookup come in through ports.
 */

import { sink } from '@/utils/log';
import { GitHubError } from '@/lib/github';
import type { GitHubClient } from '@/lib/github';

/**
 * Why an issue is closed: its problem is fixed, its check is off or no longer
 * exists, the level of the check no longer asks for it, or the repository no
 * longer deploys the site (or turned the checks off).
 */
export type CloseReason =
  'fixed' | 'off' | 'level' | 'removed' | 'undeployed' | 'disabled' | 'config';

/** How a check is set in the rules of a site. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** What a check does to the issues: raise them for errors, for errors and warnings, or not at all. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** The part of a run that decides why an issue is closed. */
export interface ClosingRun {
  /** The level each rule of the run was set to; a check not in it is off. */
  readonly levels: ReadonlyMap<string, Level>;
  /** Which findings open an issue. */
  readonly level: IssueLevel;
}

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

/** A stored issue with the host and the check it is about. */
export interface IssueOfCheck extends StoredIssue {
  /** The host the issue is about. */
  readonly host: string;
  /** The check the issue is about. */
  readonly check: string;
}

/** What a closing needs to know besides the issue it closes. */
export interface CloseContext {
  /** The GitHub client of the installation. */
  readonly api: GitHubClient;
  /** The repository. */
  readonly repo: string;
  /** The host the issue is about. */
  readonly host: string;
  /** The commit the run was made on, or null. */
  readonly sha: string | null;
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** Where the change came in, looked up when first asked for. */
  readonly origin: () => Promise<string>;
  /** Waits between two writes to GitHub. */
  readonly pause: () => Promise<void>;
}

/** The hosts a repository still deploys, and why the others are closed. */
export interface UndeployedInput {
  /** The repository. */
  readonly repo: string;
  /** The hosts that are still deployed; their issues stay open. */
  readonly hosts: ReadonlySet<string>;
  /** The commit the run was made on, or null. */
  readonly sha: string | null;
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** Waits between two writes to GitHub; no wait when not given. */
  readonly pause?: () => Promise<void>;
  /** Why the issues are closed; `undeployed` when not given. */
  readonly reason?: 'undeployed' | 'disabled' | 'config';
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

/** Reads the errors of GitHub calls and comments on issues. */
export class GitHubCalls {
  /**
   * Whether a failure says the issue no longer exists, so it is only forgotten.
   *
   * @param error - the failure
   * @returns whether GitHub answered 404 or 410
   */
  public isGone(error: unknown): boolean {
    return (
      error instanceof GitHubError &&
      (error.status === 404 || error.status === 410)
    );
  }

  /**
   * Whether a failure says GitHub is refusing the app for now, so more calls
   * would only make it worse.
   *
   * @param error - the failure
   * @returns whether GitHub answered 403 or 429
   */
  public isThrottled(error: unknown): boolean {
    return (
      error instanceof GitHubError &&
      (error.status === 403 || error.status === 429)
    );
  }

  /**
   * Comments on an issue. A comment that cannot be made must not undo the
   * change it describes, so the failure is logged and not thrown.
   *
   * @param api - the GitHub client
   * @param repo - the repository
   * @param number - the issue's number
   * @param text - the comment
   */
  public async say(
    api: GitHubClient,
    repo: string,
    number: number,
    text: string,
  ): Promise<void> {
    try {
      await api.commentOnIssue(repo, number, text);
    } catch (error) {
      sink.error('issue comment failed', repo, number, error);
    }
  }
}
