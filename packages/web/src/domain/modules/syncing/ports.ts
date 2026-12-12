/**
 * @packageDocumentation
 *
 * What the syncing module needs from outside it. The composition root
 * satisfies each port with an object built from another module's service, so
 * this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';

/** What a repository can say about where it is deployed. */
export interface RepoFiles {
  /** The paths of the repository's files. */
  readonly paths: readonly string[];
  /** The text of a file. */
  read(path: string): Promise<string>;
  /** The repository's website field. */
  readonly homepage?: string | null;
}

/** Works out where a repository is deployed. */
export interface DeploymentFinder {
  /**
   * The hosts a repository suggests it is deployed on.
   *
   * @param repo - what the repository's files say
   * @returns the hosts, empty when it is not a deployed web application
   */
  deploymentHosts(repo: RepoFiles): Promise<string[]>;
}

/** Reads a repository's configuration file. */
export interface ConfigReader {
  /**
   * The sites the repository's file at `ref` declares.
   *
   * @param api - the GitHub client
   * @param repo - the repository's full name
   * @param ref - the branch or commit
   * @returns the file's sites, or null when the file could not be read
   */
  loadConfig(
    api: GitHubClient,
    repo: string,
    ref: string,
  ): Promise<{
    readonly loaded: { readonly sites: readonly string[] } | null;
    readonly unreadable: string | null;
  }>;
}
