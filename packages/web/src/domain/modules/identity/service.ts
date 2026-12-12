/**
 * @packageDocumentation
 *
 * Signing people in and out and the OAuth server of the MCP endpoint.
 * {@link IdentityService} is what the app calls: it answers Better Auth's
 * requests, starts a sign-in with Google or GitHub, rewrites the callbacks
 * registered with the providers, reads the session a request stands for and
 * shows a person their account. {@link BetterAuth} builds the library's
 * instance once, from the app's settings and tables; {@link ClientMetadataClient}
 * fetches the metadata documents of the assistants that connect, refusing
 * anything but a small answer from a public HTTPS address. After a GitHub
 * sign-in the repositories the person can reach are read again, through a
 * port, and a failure there never undoes the sign-in.
 */

import { NextResponse } from 'next/server';
import { sink } from '@/utils/log';
import { OAuth } from '@/lib/oauth';
import { isPublicWebUrl } from '@/utils/url';
import {
  GITHUB_CALLBACK,
  GOOGLE_CALLBACK,
  LANDING_PATH,
  LegacyPaths,
  MCP_PATH,
  McpScopes,
  ReturnPathPolicy,
  SCOPE_READ,
  SCOPE_WRITE,
  SIGN_IN_FAILED_PATH,
  SignInCallback,
  USER_FIELDS,
} from './model';
import {
  UserRepository,
  SignInProviders,
  AccountStateRepository,
  ConnectionRepository,
} from './repository';
import { authTables } from './schema';
import type { Auth, AuthConfig, ConnectedApp, UserResource } from './model';
import type { User, StoredConnectedApp } from './repository';
import type { AuthSession, GithubLinkLookup } from './ports';
import type { Database } from '@/lib/cloudflare';
import type { Origin } from '@/lib/core';
import type { ClientMetadataResourceFetch } from '@better-auth/oauth-provider';

/** Retargets a request that arrived on a legacy OAuth path. */
const legacyPaths = new LegacyPaths();
/** Rewrites a provider's callback for Better Auth. */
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

/** Sign-in with Google and GitHub, the OAuth server's instance and the person's own account. */
export class IdentityService {
  /** The app's own users. */
  public readonly users: UserRepository;
  /** The person's account as the app shows it: connected assistants and the MCP address. */
  public readonly account: Account;
  /** Which providers a person signed in with. */
  public readonly providers: SignInProviders;
  readonly #better: BetterAuth;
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
   * The session the headers' cookies stand for.
   *
   * @param headers - the request's headers
   * @param live - whether to confirm with the database that the session has not been ended
   * @returns the session, or null when nobody is signed in
   */
  public async session(
    headers: Headers,
    live: boolean,
  ): Promise<AuthSession | null> {
    return this.#better.instance.api.getSession({
      headers,
      query: { disableCookieCache: live },
    });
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

/** The scopes and resource of the MCP endpoint. */
const mcpScopes = new McpScopes();

/**
 * The OAuth configuration of this app, from its sign-in settings and its users.
 *
 * @param db - the database
 * @param config - what sign-in is set up with
 * @param users - the app's own users, made on a person's first sign-in
 * @param metadata - reads the metadata documents of connecting apps
 * @returns the instance
 */
function build(
  db: Database,
  config: Readonly<AuthConfig>,
  users: UserRepository,
  metadata: ClientMetadataClient,
): Auth {
  const google = {
    ...config.google,
    redirectURI: `${config.site.url}${GOOGLE_CALLBACK}`,
  };
  const github = config.github
    ? { ...config.github, redirectURI: `${config.site.url}${GITHUB_CALLBACK}` }
    : undefined;
  return new OAuth({
    name: config.site.name,
    baseUrl: config.site.url,
    secret: config.secret,
    database: db,
    schema: authTables,
    providers: {
      google,
      ...(github ? { github } : {}),
    },
    trustedProviders: ['google', 'github'],
    scopes: ['openid', SCOPE_READ, SCOPE_WRITE],
    resource: mcpScopes.mcpResource(config.site.url),
    dynamicClientRegistration: true,
    pages: { login: '/login', consent: '/oauth/consent' },
    clientMetadata: {
      fetchResource: metadata.fetchResource,
      profile: 'mcp-2026-07-28',
    },
    userFields: USER_FIELDS,
    onSignUp: async (created) => {
      const { id } = await users.claimUser({
        email: created.email,
        name: created.name,
        picture: created.image ?? undefined,
      });
      return { appUserId: id };
    },
  }).instance;
}

/** Sign-in, sessions and the OAuth server, all from Better Auth. */
export class BetterAuth {
  readonly #db: Database;
  readonly #config: AuthConfig;
  readonly #users: UserRepository;
  readonly #metadata: ClientMetadataClient;
  #built: Auth | undefined;

  /**
   * Make the service.
   *
   * @param db - the database
   * @param config - what sign-in is set up with
   * @param users - the app's own users
   * @param metadata - reads the metadata documents of connecting apps
   */
  public constructor(
    db: Database,
    config: Readonly<AuthConfig>,
    users: UserRepository,
    metadata: ClientMetadataClient,
  ) {
    this.#db = db;
    this.#config = config;
    this.#users = users;
    this.#metadata = metadata;
  }

  /** The Better Auth instance, built the first time it is asked for. */
  public get instance(): Auth {
    this.#built ??= build(this.#db, this.#config, this.#users, this.#metadata);
    return this.#built;
  }

  /**
   * The headers of `source` that a route response should carry: its cookies.
   * Better Auth answers an API call with `Set-Cookie` headers, and the route
   * that made the call puts them on the response it sends.
   *
   * @param source - the library's response
   * @returns headers holding only the cookies
   */
  public cookiesOf(source: Response): Headers {
    const headers = new Headers(source.headers);
    headers.delete('content-type');
    headers.delete('content-length');
    return headers;
  }
}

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

/** Presents a person and their connected apps. */
export class Account {
  /** What is connected to a person's account. */
  public readonly state: AccountStateRepository;
  /** The assistants a person has approved. */
  public readonly connections: ConnectionRepository;

  /**
   * Make the service.
   *
   * @param db - the database
   * @param github - whether a person has linked GitHub
   */
  public constructor(db: Database, github: GithubLinkLookup) {
    this.state = new AccountStateRepository(db, github);
    this.connections = new ConnectionRepository(db);
  }

  /**
   * Tidy up after a person's account was deleted: nothing to do here.
   *
   * @param _user - the person whose account was deleted
   */
  public afterDeleted(_user: Readonly<User>): void {}

  /**
   * The resource for a user row.
   *
   * @param user - the row
   * @returns the resource
   */
  public userResource(user: Readonly<User>): UserResource {
    return {
      email: user.email,
      ...(user.name ? { name: user.name } : {}),
      ...(user.picture ? { picture: user.picture } : {}),
      created_at: user.created_at,
    };
  }

  /**
   * The REST resource for a stored connected app.
   *
   * @param app - the stored app
   * @returns the resource
   */
  public connectedAppResource(app: Readonly<StoredConnectedApp>): ConnectedApp {
    return {
      id: app.id,
      name: app.name,
      scopes: app.scopes,
      installs: 1,
      ...(app.uri ? { uri: app.uri, domain: new URL(app.uri).hostname } : {}),
      ...(app.logo ? { logo_uri: app.logo } : {}),
      ...(app.connectedAt
        ? { connected_at: app.connectedAt.toISOString() }
        : {}),
    };
  }

  /**
   * The address to give an assistant, for a site at `origin`.
   *
   * @param origin - the site's origin
   * @returns the MCP address
   */
  public mcpUrl(origin: string): string {
    return origin.endsWith('/')
      ? this.mcpUrl(origin.slice(0, -1))
      : `${origin}${MCP_PATH}`;
  }
}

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
