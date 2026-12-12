/**
 * @packageDocumentation
 *
 * What putting a run on GitHub works with: the limits it keeps to, the report
 * of a run of a live site or of a preview, and what it did about each check.
 * The shapes of what a run found and of the issues kept for it are declared
 * here as this module reads them; the wording and the store of issues are
 * other modules, reached through ports.
 */

import type { GitHubClient } from '@/lib/github';

/** One problem a check found. */
export interface StoredFinding {
  /** The id of the hint that found it. */
  readonly id: string;
  /** How serious it is. */
  readonly severity: 'error' | 'warning' | 'hint';
  /** What is wrong. */
  readonly message: string;
}

/** How a check is set in the rules of a site. */
export type Level = 'off' | 'on' | 'warn' | 'error';

/** What a check does to the issues: raise them for errors, for errors and warnings, or not at all. */
export type IssueLevel = 'error' | 'warning' | 'off';

/** How a preview's findings stand against the live site. */
export interface Comparison {
  /** The live host compared with. */
  readonly host: string;
  /** Findings the preview has and the live site does not. */
  readonly added: readonly StoredFinding[];
  /** Findings both have. */
  readonly existing: readonly StoredFinding[];
  /** Findings the live site has and the preview does not. */
  readonly fixed: readonly StoredFinding[];
  /** Findings that could not be compared. */
  readonly uncompared: readonly StoredFinding[];
}

/** What a run of the checks found on an address. */
export interface RunReport {
  /** The address that was checked. */
  readonly url: string;
  /** What was found. */
  readonly findings: readonly StoredFinding[];
  /** The configuration file the rules came from, or null for the defaults. */
  readonly source: string | null;
  /** What was wrong with the rules themselves. */
  readonly problems: readonly string[];
  /** The address of the full report. */
  readonly reportUrl?: string;
  /** The address of the run's data. */
  readonly dataUrl?: string;
  /** How a preview compares with the live site. */
  readonly comparison?: Comparison;
}

/** How a check run ends. */
export type Conclusion = 'success' | 'failure' | 'neutral';

/** What a check run shows. */
export interface CheckRunOutput {
  /** The title. */
  readonly title: string;
  /** The short summary. */
  readonly summary: string;
  /** The full text. */
  readonly text: string;
}

/** What the issue of one check is written from. */
export interface CheckIssueInput {
  readonly repo: string;
  readonly host: string;
  readonly url: string;
  readonly sha: string | null;
  readonly check: string;
  readonly findings: readonly StoredFinding[];
  readonly source: string | null;
  readonly problems?: readonly string[];
  readonly pageUrl?: string;
}

/** The title and body of an issue. */
export interface CheckIssueText {
  /** The title. */
  readonly title: string;
  /** The body. */
  readonly body: string;
}

/** Why the issue of a check is closed. */
export type CloseReason =
  'fixed' | 'off' | 'level' | 'removed' | 'undeployed' | 'disabled' | 'config';

/** What became of the issue of a check. */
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

/** Keeps the answer of a lookup so that it is made once however often it is asked for. */
class LookupMemo<T> {
  #answer: Promise<T> | undefined;

  /**
   * The answer, made by `make` on the first call only.
   *
   * @param make - makes the answer
   * @returns the answer
   */
  public async once(make: () => Promise<T>): Promise<T> {
    this.#answer ??= make();
    return this.#answer;
  }
}

/** Works out where an issue came from. */
export class IssueOrigin {
  /**
   * Where a change came in, for a comment: the pull request that contains the
   * commit, when GitHub will say (it needs read access to pull requests), and
   * the commit. A failure to find the pull request just leaves it out. The
   * answer is looked up once, however many sites ask for it.
   */
  public originOf(
    api: GitHubClient,
    repo: string,
    sha: string | null,
  ): () => Promise<string> {
    const remembered = new LookupMemo<string>();
    return async () =>
      remembered.once(async () => {
        if (!sha) {
          return 'the latest deployment';
        }
        const commit = `commit \`${sha.slice(0, 7)}\``;
        try {
          const [pull] = await api.pullRequestsOf(repo, sha);
          return pull ? `#${pull.number} (${commit})` : commit;
        } catch {
          return commit;
        }
      });
  }
}

/** Signs the findings of an issue. */
export class IssueSignature {
  /**
   * A fingerprint of a set of findings: the same findings give the same text in
   * any order. Numbers in a message are left out, because a message that says
   * "took 1234 ms" is the same problem when it takes 1300.
   */
  public async signatureOf(
    findings: readonly StoredFinding[],
  ): Promise<string> {
    if (findings.length === 0) {
      return '';
    }
    const text = findings
      .map(
        (found) =>
          `${found.id}\n${found.message.replaceAll(/\d+(\.\d+)?/gu, '#')}`,
      )
      .toSorted((a, b) => (a < b ? -1 : Number(a > b)))
      .join('\n\n');
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    );
    return Buffer.from(digest, 0, 8).toString('hex');
  }
}
