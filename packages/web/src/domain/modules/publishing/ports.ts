/**
 * @packageDocumentation
 *
 * What the publishing module needs from outside it: the store of the issues
 * kept for each check, the words of an issue, a comment and a check run, and
 * the catalogue of checks. The composition root satisfies each port with an
 * object built from another module's service, so this module imports no
 * other module.
 */

import type {
  CheckIssueInput,
  CheckIssueText,
  CheckRunOutput,
  CloseReason,
  Conclusion,
  IssueLevel,
  RunReport,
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
   * @param id - the check's id
   * @returns the check, or undefined for an id that is not a check
   */
  lookup(id: string): IssueCheck | undefined;
  /**
   * Whether `id` names a check of the catalogue.
   *
   * @param id - the id
   * @returns whether it is a check
   */
  has(id: string): boolean;
}

/** A stored issue with the host and the check it is about. */
export interface IssueOfCheck extends StoredIssue {
  readonly host: string;
  readonly check: string;
}

/** The issues the app keeps for each check of each host. */
export interface IssueStore {
  /** How long a claim to open an issue holds, in milliseconds. */
  readonly claimMs: number;
  /**
   * The issue of every check of a host.
   *
   * @param repo - the repository
   * @param host - the host
   * @returns the issues by check id
   */
  issuesOfHost(repo: string, host: string): Promise<Map<string, StoredIssue>>;
  /**
   * The open issues of a repository.
   *
   * @param repo - the repository
   * @returns the issues
   */
  openIssuesOf(repo: string): Promise<IssueOfCheck[]>;
  /**
   * Keep an issue.
   *
   * @param repo - the repository
   * @param host - the host
   * @param check - the check's id
   * @param issue - the issue
   */
  saveIssue(
    repo: string,
    host: string,
    check: string,
    issue: StoredIssue,
  ): Promise<void>;
  /**
   * Forget the issue with this number.
   *
   * @param repo - the repository
   * @param number - the issue's number
   */
  forgetIssue(repo: string, number: number): Promise<void>;
  /**
   * Claim the right to open the issue of a check.
   *
   * @param repo - the repository
   * @param host - the host
   * @param check - the check's id
   * @param now - the time of the claim
   * @returns whether the claim was made
   */
  claimNewIssue(
    repo: string,
    host: string,
    check: string,
    now?: Date,
  ): Promise<boolean>;
  /**
   * Give up a claim.
   *
   * @param repo - the repository
   * @param host - the host
   * @param check - the check's id
   */
  releaseIssueClaim(repo: string, host: string, check: string): Promise<void>;
  /**
   * The issues of the old kind, one for a whole site, of a repository.
   *
   * @param repo - the repository
   * @returns the issues
   */
  legacyIssuesOf(
    repo: string,
  ): Promise<{ host: string; number: number; state: string }[]>;
  /**
   * The old issue of one host.
   *
   * @param repo - the repository
   * @param host - the host
   * @returns the issue, or undefined
   */
  legacyIssueOf(
    repo: string,
    host: string,
  ): Promise<{ number: number; state: string } | undefined>;
  /**
   * Forget the old issue of a host, which the issues of its checks replace.
   *
   * @param repo - the repository
   * @param host - the host
   * @param number - the old issue's number
   */
  retireLegacyIssue(repo: string, host: string, number: number): Promise<void>;
}

/** Writes the words of an issue, a comment and a check run. */
export interface IssueWords {
  /**
   * How a run ends.
   *
   * @param report - the run's findings and comparison
   * @returns the conclusion
   */
  conclusionOfReport(
    report: Readonly<Pick<RunReport, 'findings' | 'comparison'>>,
  ): Conclusion;
  /**
   * What the check run of a report shows.
   *
   * @param report - the report
   * @returns the output
   */
  checkRunOutput(report: Readonly<RunReport>): CheckRunOutput;
  /**
   * The findings that open (and keep open) an issue at a level.
   *
   * @param findings - what was found
   * @param level - the level of the check
   * @returns the findings that count
   */
  reportedFindings(
    findings: readonly StoredFinding[],
    level: IssueLevel,
  ): StoredFinding[];
  /**
   * The title and body of the issue of a check.
   *
   * @param input - what the issue is written from
   * @returns the text
   */
  checkIssueText(input: Readonly<CheckIssueInput>): CheckIssueText;
  /**
   * The comment that says why an issue is closed.
   *
   * @param reason - why
   * @param input - where, and which rules
   * @returns the comment
   */
  closingComment(
    reason: CloseReason,
    input: Readonly<{
      repo: string;
      host: string;
      source: string | null;
      sha: string | null;
      where: string;
    }>,
  ): string;
  /**
   * The comment on an issue the app reopened.
   *
   * @param check - the check's id
   * @param host - the host
   * @returns the comment
   */
  reopenedComment(check: string, host: string): string;
  /**
   * The comment on an issue the app leaves closed.
   *
   * @param check - the check's id
   * @returns the comment
   */
  leftClosedComment(check: string): string;
  /**
   * The comment on how many problems wait for their own issues.
   *
   * @param deferred - how many
   * @returns the comment
   */
  deferredComment(deferred: number): string;
  /**
   * The comment on an issue whose problem is back.
   *
   * @param where - where it was seen
   * @returns the comment
   */
  backComment(where: string): string;
  /**
   * The comment on an issue whose problem changed.
   *
   * @param where - where it was seen
   * @returns the comment
   */
  changedComment(where: string): string;
  /**
   * The comment on an issue of the old kind that is closed.
   *
   * @returns the comment
   */
  replacedComment(): string;
}
