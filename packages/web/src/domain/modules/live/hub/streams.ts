/**
 * @packageDocumentation
 *
 * What opens event streams, as an interface.
 */

/**
 * Opens event streams.
 *
 * @public
 */
export interface EventStreams {
  /**
   * Ask the person's hub for an event stream, resuming after a position.
   *
   * @param userId - the person to stream
   * @param resume - the last sequence number the client has seen, or `null`
   * @returns the streaming response
   */
  open(userId: string, resume: number | null): Promise<Response>;
}
