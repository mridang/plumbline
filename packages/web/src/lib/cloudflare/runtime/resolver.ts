/**
 * @packageDocumentation
 *
 * What works out the app's public origin, as an interface.
 */

/**
 * Works out the app's public origin.
 *
 * @public
 */
export interface OriginResolver {
  /**
   * The app's public origin for a request.
   *
   * @param request - the incoming request
   * @returns the app's public origin
   */
  of(request: Request): string;
  /**
   * The app's public origin for request headers, as Server Components get them.
   *
   * @param headers - the headers
   * @returns the app's public origin
   */
  ofHeaders(headers: Headers): string;
}
