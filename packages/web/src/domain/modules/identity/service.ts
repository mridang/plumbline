/**
 * @packageDocumentation
 *
 * Who is signed in and who may call (identity's service): Better Auth's instance, the session of a
 * request, signing in with a provider, and the guards of the routes that
 * change something. Everything else of sign-in is kept private to this
 * package.
 */

import { sink } from '@/utils/log';
import { ApiAuth } from './guards/api-auth';
import { BetterAuth } from './better-auth';
import { ClientMetadataClient } from './client-metadata';
import { RequestGuard } from './guards/request-guard';
import { ReturnPathPolicy } from './guards/return-path';
import { LegacyPaths } from './legacy-paths';
import { SessionService } from './session';
import { SignInService, SignInCallback } from './sign-in';
import { UserRepository } from './repository';
import { Account } from './account';
import { SignInProviders } from './providers';
import type { GithubLinkLookup } from './ports';
import type { Signed } from './session';
import type { Caller } from './guards/request-guard';
import type { Auth, AuthConfig } from './better-auth';
import type { Auth as ApiCaller } from './guards/api-auth';
import type { Database } from '@/lib/cloudflare';
import type { User } from './repository';
import type { Origin } from '@/lib/core';
import type { NextResponse } from 'next/server';

const legacyPaths = new LegacyPaths();
const signInCallback = new SignInCallback();

/** What sign-in is built from. */
export interface IdentityDependencies {
  /** The database Better Auth keeps its tables in. */
  readonly db: Database;
  /** What sign-in is set up with. */
  readonly config: Readonly<AuthConfig>;
  /** Works out this site's origin. */
  readonly origins: Origin;
  /** The `fetch` the client metadata documents are read with. */
  readonly fetcher: typeof fetch;
  /** Whether a person has linked GitHub, for the account menu. */
  readonly githubLinks: GithubLinkLookup;
  /** Called after a GitHub sign-in with the person's app id and GitHub token. */
  readonly onGitHubSignIn?: (
    appUserId: number,
    accessToken: string,
  ) => Promise<void>;
}

/** Sign-in, sessions, the guards of the REST API and the OAuth server's instance. */
export class IdentityService {
  /** The app's own users. */
  public readonly users: UserRepository;
  /** The person's account as the app shows it: connected assistants and the MCP address. */
  public readonly account: Account;
  /** Which providers a person signed in with. */
  public readonly providers: SignInProviders;
  readonly #better: BetterAuth;
  readonly #sessions: SessionService;
  readonly #guard: RequestGuard;
  readonly #api: ApiAuth;
  readonly #signIn: SignInService;
  readonly #onGitHubSignIn: IdentityDependencies['onGitHubSignIn'];

  /**
   * Make the service.
   *
   * @param deps - what sign-in is built from
   */
  public constructor(deps: IdentityDependencies) {
    this.users = new UserRepository(deps.db);
    this.account = new Account(deps.db, deps.githubLinks);
    this.providers = new SignInProviders(deps.db);
    this.#onGitHubSignIn = deps.onGitHubSignIn;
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
   * Answer a request to Better Auth's endpoints. After a GitHub sign-in has
   * made its session, the repositories the person can reach are read again, as
   * a GitHub sign-in always did, so the dashboard shows what GitHub says now.
   * A failure there is logged and does not undo the sign-in.
   *
   * @param request - the request
   * @returns Better Auth's answer
   */
  public async handle(request: Request): Promise<Response> {
    const answer = await this.#better.instance.handler(request);
    if (new URL(request.url).pathname.endsWith('/callback/github')) {
      await this.refreshGitHubAccess(answer);
    }
    return answer;
  }

  /**
   * Answer a request that arrived on a legacy OAuth path, by handing it to
   * Better Auth under the path it now serves.
   *
   * @param request - the request as it arrived
   * @param path - Better Auth's path for it, relative to `/api/auth`
   * @returns Better Auth's answer
   */
  public async forward(request: Request, path: string): Promise<Response> {
    return this.handle(legacyPaths.retarget(request, path));
  }

  /**
   * Answer a provider's callback that arrived on the path registered with it.
   *
   * @param request - the request the provider sent the browser back with
   * @param provider - whose callback it is
   * @returns Better Auth's answer
   */
  public async callback(
    request: Request,
    provider: 'google' | 'github',
  ): Promise<Response> {
    return this.handle(signInCallback.callbackRequest(request, provider));
  }

  /**
   * Read the repositories a newly signed-in GitHub person can reach, with the
   * GitHub token Better Auth kept for them.
   *
   * @param answer - Better Auth's answer to the GitHub callback, carrying the session cookie
   */
  public async refreshGitHubAccess(answer: Response): Promise<void> {
    const onSignIn = this.#onGitHubSignIn;
    const cookie = answer.headers
      .getSetCookie()
      .map((line) => line.split(';', 1)[0])
      .join('; ');
    if (!onSignIn || !cookie) {
      return;
    }
    try {
      const headers = new Headers({ cookie });
      const better = this.#better.instance;
      const session = await better.api.getSession({ headers });
      if (!session) {
        return;
      }
      const context = await better.$context;
      const accounts = await context.internalAdapter.findAccounts(
        session.user.id,
      );
      const github = accounts.find(
        (account) => account.providerId === 'github',
      );
      if (!github) {
        return;
      }
      const { accessToken } = await better.api.getAccessToken({
        body: { accountId: github.id },
        headers,
      });
      if (accessToken && typeof session.user.appUserId === 'number') {
        await onSignIn(session.user.appUserId, accessToken);
      }
    } catch (error) {
      sink.error('reading the GitHub repositories after sign-in failed', error);
    }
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
   * Like {@link IdentityService.sessionUid}, but also confirms the session has not been ended.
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
