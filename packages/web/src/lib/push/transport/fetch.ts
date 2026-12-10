/**
 * @packageDocumentation
 *
 * A push transport that sends with a `fetch` function, the platform's by default.
 */

import type { PushTransport, TransportResponse } from './transport';

/**
 * Posts with a `fetch` function; the platform's by default.
 *
 * @public
 */
export class FetchPushTransport implements PushTransport {
  /**
   * Make a transport.
   *
   * @param fetcher - the `fetch` to send with
   */
  public constructor(private readonly fetcher?: typeof fetch) {}

  /**
   * POST `body` to the push service at `url` with `headers`.
   *
   * @param url - the push service's address
   * @param headers - the request headers
   * @param body - the encrypted message
   * @returns the push service's status
   */
  public async post(
    url: string,
    headers: Readonly<Record<string, string>>,
    body: BodyInit,
  ): Promise<TransportResponse> {
    const fetcher = this.fetcher ?? globalThis.fetch;
    const response = await fetcher(url, {
      method: 'POST',
      headers,
      body,
      // A push service answers where it is; a redirect would aim the message elsewhere.
      redirect: 'manual',
    });
    return { status: response.status };
  }
}
