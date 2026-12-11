/**
 * @packageDocumentation
 *
 * Works out the public origin the app is served from. Platform code implements
 * it from the request or from configuration.
 */

/**
 * Works out the app's public origin.
 *
 * @public
 */
export interface Origin {
  /**
   * The app's public origin for a request.
   *
   * @param request - the incoming request
   * @returns the app's public origin, such as `https://app.example.com`
   */
  of(request: Request): string;

  /**
   * The app's public origin for request headers, as server components get them.
   *
   * @param headers - the request headers
   * @returns the app's public origin
   */
  ofHeaders(headers: Headers): string;
}
