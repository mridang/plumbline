/**
 * @packageDocumentation
 *
 * What the tracking module needs from outside it: the store of the issues kept
 * for each check, the words of an issue and its comments, the calls to GitHub
 * that tell a gone issue from a refusal, and the fingerprint of a set of
 * findings. The composition root satisfies each port with an object built from
 * another module's service, so this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type {
  CheckIssueInput,
  CheckIssueText,
  StoredFinding,
  StoredIssue,
} from './model';

/** The issues the tracking reads and writes. */
export interface SyncStore {
  /** How long a claim to open an issue holds, in milliseconds. */
  readonly claimMs: number;
  /**
   * Keeps an issue.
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
   * Forgets the issue with this number.
   *
   * @param repo - the repository
   * @param number - the issue's number
   */
  forgetIssue(repo: string, number: number): Promise<void>;
  /**
   * Claims the right to open the issue of a check.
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
   * Gives up a claim.
   *
   * @param repo - the repository
   * @param host - the host
   * @param check - the check's id
   */
  releaseIssueClaim(repo: string, host: string, check: string): Promise<void>;
}

/** The words of an issue and of the comments that go with a change to it. */
export interface SyncWords {
  /**
   * The title and body of the issue of a check.
   *
   * @param input - what the issue is written from
   * @returns the text
   */
  checkIssueText(input: Readonly<CheckIssueInput>): CheckIssueText;
  /**
   * The comment on an issue whose problem changed.
   *
   * @param where - where it was seen
   * @returns the comment
   */
  changedComment(where: string): string;
  /**
   * The comment on an issue whose problem is back.
   *
   * @param where - where it was seen
   * @returns the comment
   */
  backComment(where: string): string;
}

/** What GitHub calls tell a sync: a gone issue, a refusal, and a comment. */
export interface IssueErrors {
  /**
   * Whether a failure says the issue no longer exists.
   *
   * @param error - the failure
   * @returns whether it is gone
   */
  isGone(error: unknown): boolean;
  /**
   * Whether a failure says GitHub is refusing the app for now.
   *
   * @param error - the failure
   * @returns whether GitHub is refusing
   */
  isThrottled(error: unknown): boolean;
  /**
   * Comments on an issue, without letting a failure undo the change it describes.
   *
   * @param api - the GitHub client
   * @param repo - the repository
   * @param number - the issue's number
   * @param text - the comment
   */
  say(
    api: GitHubClient,
    repo: string,
    number: number,
    text: string,
  ): Promise<void>;
}

/** Fingerprints a set of findings. */
export interface Fingerprint {
  /**
   * A fingerprint of a set of findings: the same findings give the same text in
   * any order.
   *
   * @param findings - the findings
   * @returns the fingerprint
   */
  signatureOf(findings: readonly StoredFinding[]): Promise<string>;
}
