/**
 * @packageDocumentation
 *
 * What the repositories module needs from outside it. The composition root
 * satisfies each port with an object built from another module's service.
 */

/** Who owns the GitHub App installation that covers a repository. */
export interface RepoOwners {
  /**
   * The installation that covers the repository.
   *
   * @param repo - the repository's full name
   * @returns the installation's id, or undefined when none covers it
   */
  installationOfRepo(repo: string): Promise<number | undefined>;
  /**
   * The person who owns an installation.
   *
   * @param installationId - the installation's id
   * @returns the person's id, or undefined when the installation is unknown
   */
  ownerOfInstallation(installationId: number): Promise<number | undefined>;
}

/** The sites of a repository, as far as a check running on them is concerned. */
export interface SiteChecking {
  /**
   * Stop the repository's sites showing as checking.
   *
   * @param repo - the repository's full name
   */
  stopChecking(repo: string): Promise<void>;
}
