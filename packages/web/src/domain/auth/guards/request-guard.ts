/**
 * @packageDocumentation
 *
 * Who is calling the sign-out routes. The browser app authenticates with its
 * signed session cookie. Because a cookie is sent automatically, a request that
 * changes anything must also come from our own pages: the browser reports where
 * a request came from in `Sec-Fetch-Site`, and anything not same-origin is
 * refused. Refusals are RFC 9457 problem documents.
 */

import { NextResponse } from 'next/server';

import { SameOriginPolicy } from './same-origin';
import type { OriginResolver } from '@/lib/cloudflare';
import type { SessionService } from '../session';
import type { User } from '../repository';

/** A problem response with the fixed shape every refusal here has. */
function refusal(
  status: 401 | 403,
  type: string,
  title: string,
  detail: string,
): NextResponse {
  return NextResponse.json(
    { type, title, status, detail },
    {
      status,
      headers: {
        'Content-Type': 'application/problem+json',
        'Cache-Control': 'no-store',
      },
    },
  );
}

/** Success carries the caller; failure carries the response to send back. */
export type Caller =
  | { readonly ok: true; readonly user: User }
  | { readonly ok: false; readonly response: NextResponse };

/** Guards the routes that change something. */
export class RequestGuard {
  readonly #sessions: SessionService;
  readonly #origins: OriginResolver;

  /**
   * Make the guard.
   *
   * @param sessions - finds who is signed in
   * @param origins - works out this site's origin
   */
  public constructor(sessions: SessionService, origins: OriginResolver) {
    this.#sessions = sessions;
    this.#origins = origins;
  }

  /**
   * The refusal for a request made from another site, or undefined when it came
   * from our own pages. Signing someone out from another site is a nuisance
   * attack, so it is checked before anything about who is signed in is revealed.
   */
  public crossSiteRefusal(request: Request): NextResponse | undefined {
    return new SameOriginPolicy(this.#origins.of(request)).allows(
      request.headers,
    )
      ? undefined
      : refusal(
          403,
          '/problems/forbidden',
          'Forbidden',
          'Cross-site requests are not allowed.',
        );
  }

  /**
   * The signed-in person for a request that changes something: 403 for a
   * request from another site, 401 when nobody is signed in or the session has
   * been ended, otherwise the person.
   */
  public async requireSignedIn(request: Request): Promise<Caller> {
    const refused = this.crossSiteRefusal(request);
    if (refused) {
      return { ok: false, response: refused };
    }
    const user = await this.#sessions.currentUser(request.headers);
    return user
      ? { ok: true, user }
      : {
          ok: false,
          response: refusal(
            401,
            '/problems/unauthorized',
            'Unauthorized',
            'Sign in first.',
          ),
        };
  }
}
