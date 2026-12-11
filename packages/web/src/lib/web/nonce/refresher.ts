/**
 * @packageDocumentation
 *
 * Giving a stored page a nonce of its own. A copy kept at the edge is shared by
 * every anonymous visitor for several minutes, and a nonce that stays the same
 * for that long is a password everyone knows; so each hit gets a fresh one,
 * swapped into the scripts and into the policy header.
 */

import { replacingHeaders } from '../headers/replace';
import { ContentSecurityPolicy } from '../policy/csp';

/**
 * Swaps the nonce of a stored page for a new one.
 *
 * @public
 */
export class NonceRefresher {
  /**
   * A copy of `stored` with `nonce` in place of the one it was stored with, and
   * `policy` as its policy header. A page whose policy carries no nonce is
   * returned as it is.
   *
   * @param stored - the page kept earlier
   * @param nonce - the nonce to put in
   * @param policy - the policy for the new nonce
   * @returns the page with the new nonce, or as it was when it has none
   */
  public async refresh(
    stored: Response,
    nonce: string,
    policy: string,
  ): Promise<Response> {
    const old = ContentSecurityPolicy.nonceOf(
      stored.headers.get('content-security-policy') ?? '',
    );
    if (old === undefined) {
      return stored;
    }
    const text = await stored.text();
    return new Response(text.replaceAll(old, nonce), {
      status: stored.status,
      statusText: stored.statusText,
      headers: replacingHeaders(stored.headers, {
        'Content-Security-Policy': policy,
      }),
    });
  }
}
