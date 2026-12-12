/**
 * @packageDocumentation
 *
 * How long a person's access to a repository is honoured, and the pure rule
 * that turns it into a cut-off time. GitHub is asked about access only when
 * the person signs in, so what is stored is a snapshot, and this is what
 * limits how stale it may be.
 */

/**
 * How long what GitHub said about a person's access is honoured, in
 * milliseconds. Losing access on GitHub takes effect within this time,
 * because the person has to sign in again to renew the snapshot.
 */
export const ACCESS_TTL_MS = 12 * 60 * 60 * 1000;

/** The most repositories kept for one person; any beyond it are dropped. */
export const MAX_REPOSITORIES = 2000;

/**
 * Works out how far back a granted repository still counts. Queries that
 * judge access by themselves (the dashboard's read models) use it so they
 * agree with the repository on where the line is.
 */
export class AccessWindow {
  /**
   * The time before which access is no longer honoured.
   *
   * @param now - the present, in milliseconds since the epoch
   * @returns the cut-off, as an ISO timestamp
   */
  public cutoffOf(now: number): string {
    return new Date(now - ACCESS_TTL_MS).toISOString();
  }
}
