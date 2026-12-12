/**
 * @packageDocumentation
 *
 * What the closing module needs from outside it: the store of the issues it
 * closes, the words of the closing comments, the calls to GitHub that tell a
 * gone issue from a refusal, the origin of a change, and the catalogue of
 * checks. The composition root satisfies each port with an object built from
 * another module's service, so this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type { CloseReason, IssueOfCheck, StoredIssue } from './model';

/** The issues the closing reads and writes. */
export interface CloserStore {
  /**
   * The open issues of a repository.
   *
   */
  openIssuesOf(repo: string): Promise<IssueOfCheck[]>;
  /**
   * The issues of the old kind, one for a whole site, of a repository.
   *
   */
  legacyIssuesOf(
    repo: string,
  ): Promise<{ host: string; number: number; state: string }[]>;
  /**
   * Keeps an issue.
   *
   */
  saveIssue(
    repo: string,
    host: string,
    check: string,
    issue: StoredIssue,
  ): Promise<void>;
  /**
   * Forgets the old issue of a host, which the issues of its checks replace.
   *
   */
  retireLegacyIssue(repo: string, host: string, number: number): Promise<void>;
}

/** The words of the comments that go with a closing. */
export interface CloserWords {
  /**
   * The comment that says why an issue is closed.
   *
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
   * The comment on an old issue that is closed in favour of the issues of its checks.
   *
   */
  replacedComment(): string;
  /**
   * The comment on an issue the app leaves closed.
   *
   */
  leftClosedComment(check: string): string;
  /**
   * The comment on an issue the app reopened.
   *
   */
  reopenedComment(check: string, host: string): string;
}

/** What GitHub calls tell a closing: a gone issue, a refusal, and a comment. */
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

/** The checks an issue can be about, as the closing asks them. */
export interface ReasonChecks {
  /**
   * Whether `id` names a check of the catalogue.
   *
   */
  has(id: string): boolean;
}
