/**
 * @packageDocumentation
 *
 * What the live dashboard needs from outside: where a site's check state is
 * written, and the push subscriptions of the people it tells. The composition
 * root satisfies them.
 */

/** What a check found, without the findings. */
export interface Counts {
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
}

/** Records on a site that a check began, ended or broke. */
export interface SiteMarks {
  /** Say that a check of the site began. */
  markChecking(userId: number, host: string, at: string): Promise<void>;
  /** Say that a check ended: what it found, or that the site did not answer. */
  markChecked(
    userId: number,
    host: string,
    result: Readonly<{ counts: Counts | null; at: string }>,
  ): Promise<void>;
  /** A check broke before it could say anything about the site. */
  markCheckFailed(userId: number, host: string): Promise<void>;
}

/** Who can see which repository, for telling the people who watch a site. */
export interface RepoAudience {
  /**
   * The people who can see `repo`.
   *
   * @param repo - the repository's full name
   * @returns their ids
   */
  peopleWithAccess(repo: string): Promise<number[]>;
}

/** A push subscription, as the notifier delivers to it. */
export interface Subscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** The push subscriptions of the people the dashboard tells. */
export interface Subscriptions {
  /** The subscriptions of one person. */
  listForUser(userId: number): Promise<readonly Subscription[]>;
}
