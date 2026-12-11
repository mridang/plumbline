/**
 * @packageDocumentation
 *
 * Who is calling. Every library takes an `Auth`, the one place that says who a
 * request is from. It is called before anything is read, and the value it
 * returns is passed to the handler as `caller`. To refuse, it throws: an
 * {@link ApiError} becomes a problem document, a `Response` is sent as it is.
 */

/**
 * Says who sent a request.
 *
 * @typeParam Caller - what the handler is told about the caller
 * @public
 */
export interface Auth<Caller> {
  /**
   * Check the request and say who sent it.
   *
   * @param request - the incoming request
   * @returns the caller
   */
  authenticate(request: Request): Caller | Promise<Caller>;
}
