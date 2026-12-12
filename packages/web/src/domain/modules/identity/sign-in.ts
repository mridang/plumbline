/**
 * @packageDocumentation
 *
 * Starting a sign-in: send the person to Google or GitHub through Better Auth,
 * and bring them back to where they were going. When they arrived from an
 * assistant's connect request, the request's signed query rides along so the
 * connection carries on once they are in.
 */

import { NextResponse } from 'next/server';

import { LANDING_PATH, SIGN_IN_FAILED_PATH } from './app';
import type { BetterAuth } from './better-auth';
import type { Origin } from '@/lib/core';
import type { ReturnPathPolicy } from './guards/return-path';

/** Starts sign-ins with Google and GitHub. */
export class SignInService {
  readonly #auth: BetterAuth;
  readonly #origins: Origin;
  readonly #returnPaths: ReturnPathPolicy;

  /**
   * Make the service.
   *
   * @param auth - Better Auth
   * @param origins - works out this site's origin
   * @param returnPaths - keeps a return path on this site
   */
  public constructor(
    auth: BetterAuth,
    origins: Origin,
    returnPaths: ReturnPathPolicy,
  ) {
    this.#auth = auth;
    this.#origins = origins;
    this.#returnPaths = returnPaths;
  }

  /**
   * Start a sign-in with a provider and redirect to its page.
   *
   * @param request - the request to the sign-in route
   * @param provider - who to sign in with
   * @param landing - where to land when the request names no `returnTo`
   * @returns the redirect, with the library's cookies
   */
  public async start(
    request: Request,
    provider: 'google' | 'github',
    landing = LANDING_PATH,
  ): Promise<NextResponse> {
    const origin = this.#origins.of(request);
    const params = new URL(request.url).searchParams;
    const oauthQuery = params.get('oauth_query');
    try {
      const answer = await this.#auth.instance.api.signInSocial({
        body: {
          provider,
          callbackURL:
            this.#returnPaths.sanitise(params.get('returnTo')) ?? landing,
          errorCallbackURL: SIGN_IN_FAILED_PATH,
          ...(oauthQuery ? { oauth_query: oauthQuery } : {}),
        },
        headers: request.headers,
        asResponse: true,
      });
      const answered: unknown = await answer.json();
      const url =
        typeof answered === 'object' && answered !== null && 'url' in answered
          ? answered.url
          : undefined;
      if (typeof url !== 'string') {
        return NextResponse.redirect(`${origin}${SIGN_IN_FAILED_PATH}`);
      }
      return NextResponse.redirect(url, {
        headers: this.#auth.cookiesOf(answer),
      });
    } catch {
      return NextResponse.redirect(`${origin}${SIGN_IN_FAILED_PATH}`);
    }
  }
}

/** Rewrites the sign-in callback request. */
export class SignInCallback {
  /**
   * The request Better Auth should see for a provider's callback that arrived on
   * the path registered with the provider: the same request, on Better Auth's
   * own callback path for that provider.
   *
   * @param request - the request the provider sent the browser back with
   * @param provider - whose callback it is
   * @returns the request to hand to Better Auth
   */
  public callbackRequest(
    request: Request,
    provider: 'google' | 'github',
  ): Request {
    const { search } = new URL(request.url);
    const url = new URL(`/api/auth/callback/${provider}${search}`, request.url);
    return new Request(url, request);
  }
}
