/**
 * @packageDocumentation
 *
 * What the issues module needs from outside it. The composition root
 * satisfies each port with an object built from another module's service, so
 * this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type { Comparison } from './model';

/** One check of the catalogue, as far as the words of an issue go. */
export interface IssueCheck {
  readonly name: string;
  readonly description: string;
  /** Where the rule comes from, when the check links it. */
  readonly reference?: string | undefined;
  /** Who usually makes the fix (the web server, the DNS zone, ...). */
  readonly fixer?: string | undefined;
}

/** The checks an issue can be about. */
export interface CheckLookup {
  /**
   * The check with this id.
   *
   * @param id - the check's id
   * @returns the check, or undefined for an id that is not a check
   */
  find(id: string): IssueCheck | undefined;
  /**
   * Whether `id` names a check of the catalogue.
   *
   * @param id - the id
   * @returns whether it is a check
   */
  has(id: string): boolean;
}

/** How a preview compared with its live site ends. */
export interface ComparisonJudge {
  /**
   * The conclusion of a check run for a comparison.
   *
   * @param comparison - how the preview's findings stand against the live site
   * @returns how the check ends
   */
  comparisonConclusion(
    comparison: Readonly<Comparison>,
  ): 'success' | 'failure' | 'neutral';
}

/** Which repositories have their checks off, and how to turn them off. */
export interface DisabledRepositories {
  /**
   * Whether checks are off for the repository, by the switch or by its file.
   *
   * @param repo - the repository's full name
   * @returns true when they are off
   */
  isRepoDisabled(repo: string): Promise<boolean>;
  /**
   * Turn the repository's checks off.
   *
   * @param userId - the person
   * @param repo - the repository's full name
   * @param at - when, as RFC 3339 text
   * @returns true when this changed anything
   */
  disableRepo(userId: number, repo: string, at: string): Promise<boolean>;
  /**
   * Stop the repository's sites showing as checking.
   *
   * @param repo - the repository's full name
   */
  stopChecking(repo: string): Promise<void>;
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

/** Everything an {@link IssuesService} is given besides its database. */
export interface IssuesPorts {
  readonly checks: CheckLookup;
  readonly comparisons: ComparisonJudge;
  readonly disabled: DisabledRepositories;
  readonly github: GithubAccess;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}
