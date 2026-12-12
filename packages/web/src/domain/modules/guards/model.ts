/**
 * @packageDocumentation
 *
 * What the guards decide with and answer with. The cross-site check refuses a
 * request that changes state when it was made from another site: the session
 * cookie is `SameSite=Lax`, which already keeps it off cross-site POSTs, and
 * this is a second layer. The types here are the answers a guard gives: the
 * person who is signed in, and the caller or the refusal to send back.
 *
 * Browsers say where a request came from in `Sec-Fetch-Site` (reliable, and
 * not affected by referrer policy) and `Origin`. A page served with
 * `Referrer-Policy: no-referrer` sends `Origin: null` on its own same-site
 * form posts, so `null` must not be treated as hostile when `Sec-Fetch-Site`
 * says the request is same-origin.
 */

import type { NextResponse } from 'next/server';

/** The app's own record of a person. */
export interface User {
  /** The app's id for the person. */
  readonly id: number;
  /** Their email. */
  readonly email: string;
  /** Their name, when known. */
  readonly name: string | null;
  /** The address of their picture, when known. */
  readonly picture: string | null;
  /** When the record was made. */
  readonly created_at: string;
  /** When it last changed. */
  readonly updated_at: string;
}

/** The outcome of a guard: the caller, or the response to send instead. */
export type Auth<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly response: Response };

/** Success carries the caller; failure carries the response to send back. */
export type Caller =
  | { readonly ok: true; readonly user: User }
  | { readonly ok: false; readonly response: NextResponse };

/** A signed-in person. */
export interface Signed {
  /** The app's own id for the person. */
  readonly uid: number;
  /** Better Auth's id for the same person. */
  readonly authUserId: string;
}

/** Decides whether a request came from our own pages. */
export class SameOriginPolicy {
  /**
   * Make the policy.
   *
   * @param origin - this site's origin
   */
  public constructor(private readonly origin: string) {}

  /**
   * Whether a request with these headers came from our own pages.
   *
   * @param headers - the request's headers
   * @returns `true` when a request with these headers came from our own pages
   */
  public allows(headers: Headers): boolean {
    const fetchSite = headers.get('sec-fetch-site');
    if (fetchSite) {
      return fetchSite === 'same-origin';
    }
    const sentFrom = headers.get('origin');
    return !sentFrom || sentFrom === this.origin;
  }
}
