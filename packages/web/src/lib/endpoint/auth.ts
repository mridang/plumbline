/**
 * @packageDocumentation
 *
 * Who is calling. Every library takes an `Auth`, the one place that says who a
 * request is from. It is called before anything is read, with the dynamic
 * segments of the path, and the value it returns is passed to the handler as
 * `caller`: the place a route's context (the signed-in person, the domain the
 * path names) is built. To refuse, it throws: an {@link ApiError} becomes a
 * problem document, a `Response` is sent as it is.
 */

/** The dynamic segments of a path, by name. */
export type Params = Readonly<Record<string, string>>;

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
   * @param params - the dynamic segments of its path, empty for a static path
   * @returns the caller
   */
  authenticate(request: Request, params: Params): Caller | Promise<Caller>;
}
