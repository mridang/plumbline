/**
 * @packageDocumentation
 *
 * What the publishing module needs from outside it: the issues kept for each
 * host, the words of a run's check run and of the issue summary, the catalogue
 * of checks, and the closing and syncing of one issue, which are the closing
 * and tracking modules. The composition root satisfies each port with an object
 * built from another module's service, so this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type {
  CheckRunOutput,
  CloseContext,
  CloseReason,
  Conclusion,
  IssueAction,
  IssueBudget,
  IssueLevel,
  RunReport,
  SiteReport,
  StoredFinding,
  StoredIssue,
} from './model';

/** One check of the catalogue, as far as the words of an issue go. */
export interface IssueCheck {
  readonly name: string;
  readonly description: string;
  /** Where the rule comes from, when the check links it. */
  readonly reference?: string;
  /** Who usually makes the fix (the web server, the DNS zone, ...). */
  readonly fixer?: string;
}

/** The checks an issue can be about. */
export interface CheckLookup {
  /**
   * The check with this id.
   *
   */
  lookup(id: string): IssueCheck | undefined;
  /**
   * Whether `id` names a check of the catalogue.
   *
   */
  has(id: string): boolean;
}

/** The issues the publisher reads. */
export interface IssueStore {
  /**
   * The issue of every check of a host.
   *
   */
  issuesOfHost(repo: string, host: string): Promise<Map<string, StoredIssue>>;
  /**
   * The old issue of one host.
   *
   */
  legacyIssueOf(
    repo: string,
    host: string,
  ): Promise<{ number: number; state: string } | undefined>;
}

/** Writes the words of a check run and of a run's findings. */
export interface IssueWords {
  /**
   * How a run ends.
   *
   */
  conclusionOfReport(
    report: Readonly<Pick<RunReport, 'findings' | 'comparison'>>,
  ): Conclusion;
  /**
   * What the check run of a report shows.
   *
   */
  checkRunOutput(report: Readonly<RunReport>): CheckRunOutput;
  /**
   * The findings that open (and keep open) an issue at a level.
   *
   */
  reportedFindings(
    findings: readonly StoredFinding[],
    level: IssueLevel,
  ): StoredFinding[];
  /**
   * The comment on how many problems wait for their own issues.
   *
   */
  deferredComment(deferred: number): string;
}

/** Closes and reopens the issues of a site, as the closing module does. */
export interface IssueCloserPort {
  /**
   * Closes the one issue of the old kind a host had.
   *
   */
  retireLegacy(
    context: Readonly<CloseContext>,
    legacy: Readonly<{ number: number; state: string }>,
  ): Promise<void>;
  /**
   * Closes the issue of a check, as done or as not planned, and says why.
   *
   */
  closeIssue(
    context: Readonly<CloseContext>,
    check: string,
    stored: Readonly<StoredIssue>,
    reason: CloseReason,
  ): Promise<void>;
  /**
   * Closes what the repository no longer deploys.
   *
   */
  closeUndeployed(
    api: GitHubClient,
    input: Readonly<{
      repo: string;
      hosts: ReadonlySet<string>;
      sha: string | null;
      source: string | null;
      pause?: () => Promise<void>;
      reason?: 'undeployed' | 'disabled' | 'config';
    }>,
  ): Promise<void>;
  /**
   * Reopens the issue a person closed while its problem is still there.
   *
   */
  reopenIssue(
    api: GitHubClient,
    input: Readonly<{
      repo: string;
      host: string;
      check: string;
      issue: Readonly<StoredIssue>;
    }>,
  ): Promise<boolean>;
  /**
   * Why an open issue of a check that reports nothing now is closed.
   *
   */
  reasonToClose(
    checks: CheckLookup,
    check: string,
    report: Readonly<SiteReport>,
    anyFinding: boolean,
  ): CloseReason;
}

/** Brings the issue of one check in line with a run, as the tracking module does. */
export interface CheckSyncerPort {
  /**
   * Brings the issue of one check in line with what it found.
   *
   */
  syncCheck(
    context: Readonly<CloseContext>,
    report: Readonly<SiteReport>,
    budget: IssueBudget,
    check: string,
    found: readonly StoredFinding[],
    stored: Readonly<StoredIssue> | undefined,
    now: Date,
  ): Promise<IssueAction>;
}

/** What GitHub calls tell the publisher: a gone issue, a refusal, and a comment. */
export interface IssueErrors {
  /**
   * Whether a failure says the issue no longer exists.
   *
   */
  isGone(error: unknown): boolean;
  /**
   * Whether a failure says GitHub is refusing the app for now.
   *
   */
  isThrottled(error: unknown): boolean;
  /**
   * Comments on an issue, without letting a failure undo the change it describes.
   *
   */
  say(
    api: GitHubClient,
    repo: string,
    number: number,
    text: string,
  ): Promise<void>;
}

/** Finds where a change came in, for a comment. */
export interface OriginLookup {
  /**
   * Where a change came in, looked up once however often it is asked for.
   *
   */
  originOf(
    api: GitHubClient,
    repo: string,
    sha: string | null,
  ): () => Promise<string>;
}

/** Fingerprints a set of findings. */
export interface Fingerprint {
  /**
   * A fingerprint of a set of findings.
   *
   */
  signatureOf(findings: readonly StoredFinding[]): Promise<string>;
}
