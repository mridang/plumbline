/**
 * @packageDocumentation
 *
 * What the GitHub module needs from outside it. The composition root satisfies
 * each port with an object built from another module's service.
 */

/** Whether a repository's checks are turned off, which its deliveries must respect. */
export interface RepoSwitches {
  /**
   * Whether checks are off for the repository, by the switch or by its file.
   *
   * @param repo - the repository's full name
   * @returns true when they are off
   */
  isRepoDisabled(repo: string): Promise<boolean>;
  /**
   * Whether a person turned the repository's checks off with the switch.
   *
   * @param repo - the repository's full name
   * @returns true when the switch is off
   */
  isRepoSwitchedOff(repo: string): Promise<boolean>;
}
