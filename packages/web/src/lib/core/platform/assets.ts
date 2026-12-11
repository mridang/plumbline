/**
 * @packageDocumentation
 *
 * The static files the app ships with, served by the platform.
 */

/**
 * Answers a request for a static file the app ships with.
 *
 * @typeParam Req - the request type
 * @typeParam Res - the response type
 * @public
 */
export interface Assets<Req, Res> {
  /**
   * Fetch the static file a request asks for.
   *
   * @param request - the request for the file
   * @returns the response carrying the file, or a not-found response
   */
  fetch(request: Req): Promise<Res>;
}
