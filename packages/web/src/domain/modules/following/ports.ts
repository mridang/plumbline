/**
 * @packageDocumentation
 *
 * What the following module needs from outside it: the store of the issues
 * the app opened, the publisher that reopens and closes them, and GitHub as
 * the app. The composition root satisfies each port with an object built from
 * another module's service, so this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type { IssueOfCheck, StoredIssue } from './model';

/** The issues the app opened, as far as following them goes. */
export interface IssueStore {
  /**
   * The issue of a repository with this number.
   *
   * @param repo - the repository
   * @param number - the issue's number
   * @returns the issue, or undefined when the app did not open it
   */
  issueNumbered(
    repo: string,
    number: number,
  ): Promise<IssueOfCheck | undefined>;
  /**
   * Forget the issue with this number.
   *
   * @param repo - the repository
   * @param number - the issue's number
   */
  forgetIssue(repo: string, number: number): Promise<void>;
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
}

/** Reopens and closes the issues the app opened. */
export interface IssuePublisher {
  /**
   * Reopen, with a comment, the issue a person closed while its problem is still there.
   *
   * @param api - the installation's client
   * @param input - the issue and where it is
   * @returns false when the limit of reopenings is reached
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
   * Close what the repository no longer deploys, or everything when its checks are off.
   *
   * @param api - the installation's client
   * @param input - what to close and why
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
   * Wait between two writes to GitHub.
   *
   * @returns once the pause is over
   */
  pauseBetweenWrites(): Promise<void>;
}

/** Acting on GitHub as the app. */
export interface GithubAccess {
  /**
   * The installation of the app that holds a repository.
   *
   * @param repo - the repository's full name
   * @returns the installation's id, or undefined
   */
  installationOfRepo(repo: string): Promise<number | undefined>;
  /**
   * Whether the app is set up here.
   *
   * @returns false where GitHub is not configured
   */
  isConfigured(): boolean;
  /**
   * A client that acts as the app on one installation.
   *
   * @param installationId - the installation
   * @returns the client
   */
  installationClient(installationId: number): Promise<GitHubClient>;
}
