/**
 * @packageDocumentation
 *
 * The `fetch` the app's outbound clients (GitHub, Google, web push) send
 * through. The app identifies itself on every request it makes, so the
 * libraries that call those services do not have to know the app's name.
 */

/** The name the app sends in the `User-Agent` header of its outbound requests. */
export const USER_AGENT = 'plumbline';

/** Makes the fetch that names Plumbline to the servers it calls. */
export class OutboundFetch {
  /**
   * Wrap a `fetch` so every request it sends carries the app's `User-Agent`.
   *
   * @param fetcher - the `fetch` to send through
   * @param userAgent - the value of the `User-Agent` header
   * @returns a `fetch` that sets the header on every request
   */
  public identifiedFetch(
    fetcher: typeof fetch,
    userAgent: string = USER_AGENT,
  ): typeof fetch {
    return async (input, init) => {
      // The later headers win, so the request's own headers are kept, and the
      // app's name replaces any User-Agent the caller set.
      const headers = new Map<string, string>([
        ...new Headers(input instanceof Request ? input.headers : undefined),
        ...new Headers(init?.headers),
        ['user-agent', userAgent],
      ]);
      return fetcher(input, { ...init, headers: [...headers] });
    };
  }
}
