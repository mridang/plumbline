/**
 * @packageDocumentation
 *
 * The one place a push request leaves for the network, as an interface, so the app can hand in a transport that sends through its own safe fetcher and a test can hand in one that talks to a server of its own.
 */

/**
 * @packageDocumentation
 *
 * The one place a push request leaves for the network. The app can hand in a
 * transport that sends through its own safe fetcher; a test can hand in a
 * transport that talks to a server of its own.
 */

/**
 * What a push service answered.
 *
 * @public
 */
export interface TransportResponse {
  /** The HTTP status. */
  readonly status: number;
}

/**
 * Posts one encrypted push message.
 *
 * @public
 */
export interface PushTransport {
  /**
   * POST `body` to the push service at `url` with `headers`.
   *
   * @param url - the push service's address
   * @param headers - the headers
   * @param body - the encrypted message
   * @returns the push service's status
   */
  post(
    url: string,
    headers: Readonly<Record<string, string>>,
    body: BodyInit,
  ): Promise<TransportResponse>;
}
