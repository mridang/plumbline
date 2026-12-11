/**
 * @packageDocumentation
 *
 * How the OAuth server reads a connecting app's metadata document on Workers.
 * The library's own transport is Node-only, so this one uses `fetch`: the
 * address must be an HTTPS address of a named host (never an IP literal),
 * redirects are never followed, and the answer is cut off at a small size.
 * Workers cannot reach private addresses, which is what the DNS pinning of the
 * Node transport guards against.
 */

import { isPublicWebUrl } from '@/utils/url';

import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';

/** The most a metadata document may weigh. */
const MAX_BYTES = 65_536;

/** How long to wait for a document. */
const TIMEOUT_MS = 5000;

/** Fetches the metadata documents of apps that connect to the OAuth server. */
export class ClientMetadataClient {
  readonly #fetcher: typeof fetch;

  /**
   * Make the client.
   *
   * @param fetcher - the `fetch` to ask with
   */
  public constructor(fetcher: typeof fetch) {
    this.#fetcher = fetcher;
  }

  /**
   * Fetch a metadata document or key set for the OAuth server.
   *
   * @param input - the document's address
   * @param init - request options from the library
   * @returns the answer, with its body limited to {@link MAX_BYTES}
   */
  public readonly fetchResource: ClientMetadataResourceFetch = async (
    input,
    init,
  ) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.protocol !== 'https:' || !isPublicWebUrl(url.href)) {
      return new Response(null, { status: 400 });
    }
    const response = await this.#fetcher(url, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.arrayBuffer();
    return body.byteLength > MAX_BYTES
      ? new Response(null, { status: 502 })
      : new Response(body, {
          status: response.status,
          headers: response.headers,
        });
  };
}
