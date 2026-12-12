/**
 * @packageDocumentation
 *
 * What identity needs from outside it. The composition root satisfies each
 * port with an object built from another module's service.
 */

/** The session a cookie stands for, as far as other modules read it. */
export interface AuthSession {
  /** The person the session belongs to. */
  readonly user: {
    /** The sign-in system's id for the person. */
    readonly id: string;
    /** The app's own id for the person, once their record is linked. */
    readonly appUserId?: unknown;
  };
}

/** Whether a person has linked a GitHub account to theirs. */
export interface GithubLinkLookup {
  /**
   * Whether the person has linked GitHub.
   *
   * @param userId - the app's id for the person
   * @returns true when a link exists
   */
  hasLink(userId: number): Promise<boolean>;
}

/** What the site calls itself and where it lives, for the sign-in and OAuth pages. */
export interface Site {
  /** The name shown on the sign-in and approval pages. */
  readonly name: string;
  /** The public address, with no trailing slash. */
  readonly url: string;
}
