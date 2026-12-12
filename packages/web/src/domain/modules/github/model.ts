/**
 * @packageDocumentation
 *
 * What the GitHub module knows and says about itself: the account a person
 * connected, the installations of the app they own and the repositories read
 * from them, the repository names the routes accept, and the cookie and path
 * the connect round trip uses. Names that look like repositories are
 * validated here once, so a route never builds a path out of text GitHub
 * would not accept.
 */

import type { githubInstallations, githubLinks } from './schema';

/** The GitHub account a person connected. */
export type GitHubLink = typeof githubLinks.$inferSelect;

/** An installation of the app. */
export type Installation = typeof githubInstallations.$inferSelect;

/** A repository of an installation, with its hosts read out of the JSON column. */
export interface StoredRepo {
  readonly installation_id: number;
  readonly full_name: string;
  readonly default_branch: string;
  /** The hosts the repository is deployed on; empty when it is not a web application. */
  readonly hosts: readonly string[];
  readonly analysed_at: string;
}

/** What the analysis of one repository found. */
export interface AnalysedRepo {
  readonly full_name: string;
  readonly default_branch: string;
  readonly hosts: readonly string[];
}

/** The short-lived cookie holding the one-time `state` of a round trip to GitHub. */
export const GITHUB_STATE_COOKIE = 'plumbline_github_state';

/** Where people land after connecting, or with a reason connecting failed. */
export const GITHUB_PATH = '/github';

/** A GitHub owner: letters, digits and single hyphens. */
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/u;

/** A GitHub repository name: letters, digits, dots, underscores and hyphens. */
const NAME = /^[A-Za-z0-9._-]{1,100}$/u;

/** A name made only of dots (`.`, `..`), which is a path and not a repository. */
const ONLY_DOTS = /^\.+$/u;

/** Reads repository names out of addresses. */
export class RepoName {
  /**
   * The repository the path names (`owner/name`), or null when it cannot be one
   * (a name that does not match GitHub's, or `.` and `..`).
   *
   * @param owner - the owner from the path
   * @param name - the name from the path
   * @returns `owner/name`, or null
   */
  public of(owner: string, name: string): string | null {
    return OWNER.test(owner) && NAME.test(name) && !ONLY_DOTS.test(name)
      ? `${owner}/${name}`
      : null;
  }
}
