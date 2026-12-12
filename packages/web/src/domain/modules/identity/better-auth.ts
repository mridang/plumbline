/**
 * @packageDocumentation
 *
 * This app's sign-in and OAuth server: the values the shared OAuth library
 * (`@/lib/oauth`) is configured with. People sign in with Google or GitHub;
 * assistants connect through the OAuth server, whose scopes and protected
 * resource are plumbline's. The app's own `users` row is made on a person's
 * first sign-in, through the hook below, and linked by `appUserId`.
 */

import { OAuth } from '@/lib/oauth';
import { SCOPE_READ, SCOPE_WRITE, McpScopes } from './scopes';
import { authTables } from './schema';
import type { OAuthInstance, OAuthProvider } from '@/lib/oauth';
import type { Database } from '@/lib/cloudflare';
import type { Site } from './ports';
import type { UserRepository } from './repository';
import type { ClientMetadataClient } from './client-metadata';

const mcpScopes = new McpScopes();

/** The extra columns of this app's sign-in user: the link to its own row. */
const USER_FIELDS = {
  appUserId: { type: 'number', required: false, input: false },
} as const;

/** Where Google sends people back after consent: the path registered with Google. */
export const GOOGLE_CALLBACK = '/auth/callback';

/** Where GitHub sends people back after a sign-in: the path registered with GitHub. */
export const GITHUB_CALLBACK = '/auth/github/callback';

/** The auth instance of this app. */
export type Auth = OAuthInstance<typeof USER_FIELDS>;

/** What sign-in is set up with: the secret that signs sessions and the providers. */
export interface AuthConfig {
  /** The secret that signs the session cookie. */
  readonly secret: string;
  /** The site's name and address, for the callbacks and the OAuth pages. */
  readonly site: Site;
  /** Signing in with Google. */
  readonly google: OAuthProvider;
  /** Signing in with GitHub, when it is set up. */
  readonly github?: OAuthProvider;
}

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
  // The callback paths registered with Google and GitHub today. Sign-in must
  // keep sending these, because the provider consoles cannot be changed before
  // this release; the routes under them hand the request to Better Auth.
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
    // MCP assistants register their own client without a session, as they did
    // before sign-in moved to Better Auth; off, /oauth2/register answers 403.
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
