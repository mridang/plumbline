/**
 * @packageDocumentation
 *
 * A push transport that sends with a `fetch` function the caller hands in.
 */

import type { PushTransport, TransportResponse } from './transport';

/**
 * Posts with a `fetch` function.
 *
 * @public
 */
export class FetchPushTransport implements PushTransport {
  /**
   * Make a transport.
   *
   * @param fetcher - the `fetch` to send with
   */
  public constructor(private readonly fetcher: typeof fetch) {}

  /**
   * POST `body` to the push service at `url` with `headers`. Redirects are not
   * followed: a push service answers where it is, and a redirect would aim the
   * message somewhere else.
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
    const response = await this.fetcher(url, {
      method: 'POST',
      headers,
      body,
      redirect: 'manual',
    });
    return { status: response.status };
  }
}
