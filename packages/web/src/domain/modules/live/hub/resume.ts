/**
 * @packageDocumentation
 *
 * Where a reconnecting event-stream client wants to pick up again.
 */

/** A string of digits and nothing else. */
const DIGITS_ONLY = /^\d+$/u;

/**
 * Reads the position a reconnecting client has reached.
 *
 * @public
 */
export class SseResume {
  /**
   * Read where a reconnecting client wants to resume.
   * @param lastEventId - The `Last-Event-ID` header, if any.
   * @param after - The `after` query parameter, if any.
   * @returns The last sequence number the client has seen, or `null` for a
   * client that has seen none and wants only what happens from now on.
   */
  public parse(
    lastEventId: string | null | undefined,
    after?: string | null,
  ): number | null {
    const found = [lastEventId, after].find(
      (candidate) =>
        candidate !== undefined &&
        candidate !== null &&
        DIGITS_ONLY.test(candidate.trim()),
    );
    return found === undefined || found === null ? null : Number(found.trim());
  }
}
