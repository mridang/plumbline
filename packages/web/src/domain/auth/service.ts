/**
 * @packageDocumentation
 *
 * Who is signed in and who may call: Better Auth's instance, the session of a
 * request, signing in with a provider, and the guards of the routes that
 * change something. Everything else of sign-in is kept private to this
 * package.
 */

import { ApiAuth } from './guards/api-auth';
import { BetterAuth } from './better-auth';
import { ClientMetadataClient } from './client-metadata';
import { RequestGuard } from './guards/request-guard';
import { ReturnPathPolicy } from './guards/return-path';
import { SessionService } from './session';
import { SignInService } from './sign-in';
import { UserRepository } from './repository';
import type { Signed } from './session';
import type { Caller } from './guards/request-guard';
import type { Auth, AuthConfig } from './better-auth';
import type { Auth as ApiCaller } from './guards/api-auth';
import type { Database } from '@/domain/db';
import type { User } from './repository';
import type { OriginResolver } from '@/lib/cloudflare';
import type { NextResponse } from 'next/server';

/** What sign-in is built from. */
export interface AuthDependencies {
  /** The database Better Auth keeps its tables in. */
  readonly db: Database;
  /** What sign-in is set up with. */
  readonly config: Readonly<AuthConfig>;
  /** Works out this site's origin. */
  readonly origins: OriginResolver;
  /** The `fetch` the client metadata documents are read with. */
  readonly fetcher: typeof fetch;
}

/** Sign-in, sessions, the guards of the REST API and the OAuth server's instance. */
export class AuthService {
  /** The app's own users. */
  public readonly users: UserRepository;
  readonly #better: BetterAuth;
  readonly #sessions: SessionService;
  readonly #guard: RequestGuard;
  readonly #api: ApiAuth;
  readonly #signIn: SignInService;

  /**
   * Make the service.
   *
   * @param deps - what sign-in is built from
   */
  public constructor(deps: AuthDependencies) {
    this.users = new UserRepository(deps.db);
    this.#better = new BetterAuth(
      deps.db,
      deps.config,
      this.users,
      new ClientMetadataClient(deps.fetcher),
    );
    this.#sessions = new SessionService(this.#better, this.users);
    this.#guard = new RequestGuard(this.#sessions, deps.origins);
    this.#api = new ApiAuth(this.#sessions, deps.origins);
    this.#signIn = new SignInService(
      this.#better,
      deps.origins,
      new ReturnPathPolicy(),
    );
  }

  /** The Better Auth instance, built the first time it is asked for. */
  public get instance(): Auth {
    return this.#better.instance;
  }

  /**
   * The headers of `source` that a route response should carry: its cookies.
   *
   * @param source - the library's response
   * @returns headers holding only the cookies
   */
  public cookiesOf(source: Response): Headers {
    return this.#better.cookiesOf(source);
  }

  /**
   * Who is signed in, from the session cookie alone.
   *
   * @param headers - the request's headers
   * @param live - whether to confirm with the database that the session has not been ended
   * @returns who is signed in
   */
  public async signedIn(
    headers: Headers,
    live = false,
  ): Promise<Signed | null> {
    return this.#sessions.signedIn(headers, live);
  }

  /**
   * The user for a request, or null when not signed in or the session was ended.
   *
   * @param headers - the request's headers
   * @returns the user
   */
  public async currentUser(headers: Headers): Promise<User | null> {
    return this.#sessions.currentUser(headers);
  }

  /**
   * The signed-in user's id from the session alone, with no database read.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async sessionUid(headers: Headers): Promise<number | null> {
    return this.#sessions.sessionUid(headers);
  }

  /**
   * Like {@link AuthService.sessionUid}, but also confirms the session has not been ended.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async liveSessionUid(headers: Headers): Promise<number | null> {
    return this.#sessions.liveSessionUid(headers);
  }

  /**
   * The id of the person calling the REST API.
   *
   * @param request - the request
   * @returns the id
   */
  public async liveUid(request: Request): Promise<number> {
    return this.#api.liveUid(request);
  }

  /**
   * The person calling the REST API.
   *
   * @param request - the request
   * @returns the user
   */
  public async user(request: Request): Promise<User> {
    return this.#api.user(request);
  }

  /**
   * The id of the caller, or the response to send back instead.
   *
   * @param request - the request
   * @returns the id or the refusal
   */
  public async requireLiveUid(request: Request): Promise<ApiCaller<number>> {
    return this.#api.requireLiveUid(request);
  }

  /**
   * The caller, or the response to send back instead.
   *
   * @param request - the request
   * @returns the user or the refusal
   */
  public async requireUser(request: Request): Promise<ApiCaller<User>> {
    return this.#api.requireUser(request);
  }

  /**
   * The signed-in caller of a route that changes something, or the refusal.
   *
   * @param request - the request
   * @returns the caller or the refusal
   */
  public async requireSignedIn(request: Request): Promise<Caller> {
    return this.#guard.requireSignedIn(request);
  }

  /**
   * The refusal of a request that comes from another site, if it does.
   *
   * @param request - the request
   * @returns the refusal, or undefined
   */
  public crossSiteRefusal(request: Request): NextResponse | undefined {
    return this.#guard.crossSiteRefusal(request);
  }

  /**
   * Start a sign-in with a provider and redirect to its page.
   *
   * @param request - the request to the sign-in route
   * @param provider - who to sign in with
   * @param landing - where to land when the request names no `returnTo`
   * @returns the redirect, with the library's cookies
   */
  public async startSignIn(
    request: Request,
    provider: 'google' | 'github',
    landing?: string,
  ): Promise<NextResponse> {
    return this.#signIn.start(request, provider, landing);
  }
}
