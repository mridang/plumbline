/**
 * @packageDocumentation
 *
 * Who is calling, and whether they may. {@link SessionService} finds the
 * person behind a request's session cookie. {@link ApiAuth} guards the REST
 * API: the caller of a request is the signed-in person, and because a cookie
 * is sent automatically, a request that changes anything must also come from
 * our own pages (`Sec-Fetch-Site`) or it is refused. {@link RequestGuard}
 * guards the routes that change something outside the API in the same way and
 * answers a refusal as a problem response. The sign-in system and the table
 * of users come in through ports.
 */

import { NextResponse } from 'next/server';

import { ApiError } from '@/lib/api';
import { errorContext } from '@/utils/tracing';
import { SameOriginPolicy } from './model';
import type { Origin } from '@/lib/core';
import type { Auth, Caller, Signed, User } from './model';
import type { AuthSessions, UserLookup } from './ports';

/** What the guards are built from. */
export interface GuardsDependencies {
  /** The session store of the sign-in system. */
  readonly sessions: AuthSessions;
  /** The app's own users. */
  readonly users: UserLookup;
  /** Works out this site's origin. */
  readonly origins: Origin;
}

/** Methods that change nothing, so another site may make them. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Finds the caller of a REST request, or refuses it. */
export class ApiAuth {
  readonly #sessions: SessionService;
  readonly #origins: Origin;

  /**
   * Make the guard.
   *
   * @param sessions - finds who is signed in
   * @param origins - works out this site's origin
   */
  public constructor(sessions: SessionService, origins: Origin) {
    this.#sessions = sessions;
    this.#origins = origins;
  }

  /**
   * The live person's id.
   *
   * @param request - the request
   * @returns the id
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  public async liveUid(request: Request): Promise<number> {
    return this.#authenticate(request, async () =>
      this.#sessions.liveSessionUid(request.headers),
    );
  }

  /**
   * The person's record.
   *
   * @param request - the request
   * @returns the person
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  public async user(request: Request): Promise<User> {
    return this.#authenticate(request, async () =>
      this.#sessions.currentUser(request.headers),
    );
  }

  /**
   * The live person's id, for code that answers with a response rather than throwing.
   *
   * @param request - the request
   * @returns the id or the refusal
   */
  public async requireLiveUid(request: Request): Promise<Auth<number>> {
    return this.#outcome(async () => this.liveUid(request));
  }

  /**
   * The person's record, for code that answers with a response rather than throwing.
   *
   * @param request - the request
   * @returns the person or the refusal
   */
  public async requireUser(request: Request): Promise<Auth<User>> {
    return this.#outcome(async () => this.user(request));
  }

  /**
   * Whether a request that changes things came from another site.
   *
   * @param request - the request
   * @returns true when it is cross-site
   */
  #crossSite(request: Request): boolean {
    return (
      !SAFE_METHODS.has(request.method) &&
      !new SameOriginPolicy(this.#origins.of(request)).allows(request.headers)
    );
  }

  /**
   * Run the cross-site check, then `identify`.
   *
   * @param request - the request
   * @param identify - finds the caller
   * @returns the caller
   * @throws {ApiError} a 403 for a cross-site write, a 401 when nobody is signed in
   */
  async #authenticate<T>(
    request: Request,
    identify: () => Promise<T | null>,
  ): Promise<T> {
    if (this.#crossSite(request)) {
      throw ApiError.forbidden('Cross-site requests are not allowed.');
    }
    const caller = await identify();
    if (caller === null) {
      throw ApiError.unauthorized();
    }
    return caller;
  }

  /**
   * Run a guard and turn its refusal into a response.
   *
   * @param run - the guard
   * @returns the caller, or the refusal as a response
   */
  async #outcome<T>(run: () => Promise<T>): Promise<Auth<T>> {
    try {
      return { ok: true, value: await run() };
    } catch (error) {
      if (error instanceof ApiError) {
        return { ok: false, response: error.toResponse() };
      }
      throw error;
    }
  }
}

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

/** Guards the routes that change something. */
export class RequestGuard {
  readonly #sessions: SessionService;
  readonly #origins: Origin;

  /**
   * Make the guard.
   *
   * @param sessions - finds who is signed in
   * @param origins - works out this site's origin
   */
  public constructor(sessions: SessionService, origins: Origin) {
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

/** Finds out who is signed in. */
export class SessionService {
  readonly #auth: AuthSessions;
  readonly #users: UserLookup;

  /**
   * Make the service.
   *
   * @param auth - the session store of the sign-in system
   * @param users - the app's own users
   */
  public constructor(auth: AuthSessions, users: UserLookup) {
    this.#auth = auth;
    this.#users = users;
  }

  /**
   * The person behind a request's cookies, or null when nobody is signed in.
   *
   * @param headers - the request's headers
   * @param live - whether to confirm with the database that the session has not been ended
   * @returns who is signed in
   */
  public async signedIn(
    headers: Headers,
    live = false,
  ): Promise<Signed | null> {
    const found = await this.#auth.session(headers, live);
    const uid = found?.user.appUserId;
    if (!found || typeof uid !== 'number') {
      return null;
    }
    await errorContext.set({ 'user.id': uid, 'auth.method': 'session' });
    return { uid, authUserId: found.user.id };
  }

  /**
   * The user for a request, or null when not signed in or the session was
   * ended (the person signed out everywhere, or the account is gone).
   *
   * @param headers - the request's headers
   * @returns the user
   */
  public async currentUser(headers: Headers): Promise<User | null> {
    const found = await this.signedIn(headers, true);
    if (!found) {
      return null;
    }
    return (await this.#users.getUserById(found.uid)) ?? null;
  }

  /**
   * The signed-in user's id from the session alone, with no database read; a
   * session ended elsewhere is still accepted until its short-lived copy
   * expires. Use {@link SessionService.liveSessionUid} for anything that
   * changes data.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async sessionUid(headers: Headers): Promise<number | null> {
    const found = await this.signedIn(headers);
    return found?.uid ?? null;
  }

  /**
   * Like {@link SessionService.sessionUid}, but also confirms the session has
   * not been ended.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async liveSessionUid(headers: Headers): Promise<number | null> {
    const found = await this.signedIn(headers, true);
    return found?.uid ?? null;
  }
}

/**
 * The guards of the app, each built over the same sessions: who is signed in,
 * the REST API's caller, and the guard of the routes that change something.
 */
export class GuardsService {
  /** Finds out who is signed in. */
  public readonly sessions: SessionService;
  /** Guards the REST API. */
  public readonly api: ApiAuth;
  /** Guards the routes that change something outside the API. */
  public readonly request: RequestGuard;

  /**
   * Make the guards.
   *
   * @param deps - the sign-in system, the users and the origin of this site
   */
  public constructor(deps: GuardsDependencies) {
    this.sessions = new SessionService(deps.sessions, deps.users);
    this.api = new ApiAuth(this.sessions, deps.origins);
    this.request = new RequestGuard(this.sessions, deps.origins);
  }
}
