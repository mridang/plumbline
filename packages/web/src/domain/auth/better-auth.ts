/**
 * @packageDocumentation
 *
 * Sign-in, sessions and the OAuth server for the MCP endpoint, all from one
 * vendor: Better Auth. People sign in with Google or GitHub; assistants connect
 * through the OAuth server (`mcp()` with client metadata documents). The
 * library owns its tables (`schema.ts`); the app's own `users` row is
 * made on a person's first sign-in and linked by `appUserId`.
 */

import { cimd } from '@better-auth/cimd';
import { mcp } from '@better-auth/mcp';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { jwt } from 'better-auth/plugins';

import { SCOPE_READ, SCOPE_WRITE } from '@/domain/mcp';
import { SITE_NAME, SITE_URL } from '@/domain/site';
import { authTables } from './schema';
import type { Database } from '@/domain/db';
import type { UserRepository } from './repository';
import type { ClientMetadataClient } from './client-metadata';

/** Where the MCP endpoint is: the resource an access token is issued for. */
export const MCP_RESOURCE = `${SITE_URL}/mcp`;

/** An OAuth app's client id and secret. */
export interface OAuthClient {
  readonly clientId: string;
  readonly clientSecret: string;
}

/** What sign-in is set up with: the secret that signs sessions and the providers. */
export interface AuthConfig {
  /** The secret that signs the session cookie. */
  readonly secret: string;
  /** Signing in with Google. */
  readonly google: OAuthClient;
  /** Signing in with GitHub, when it is set up. */
  readonly github?: OAuthClient;
}

/**
 * Build the auth instance.
 *
 * @param db - the database
 * @param config - what sign-in is set up with
 * @param users - the app's own users, made on a person's first sign-in
 * @param metadata - reads the metadata documents of connecting apps
 * @returns the auth instance
 */
function build(
  db: Database,
  config: Readonly<AuthConfig>,
  users: UserRepository,
  metadata: ClientMetadataClient,
) {
  return betterAuth({
    appName: SITE_NAME,
    baseURL: SITE_URL,
    secret: config.secret,
    database: drizzleAdapter(db, { provider: 'sqlite', schema: authTables }),
    disabledPaths: ['/token'],
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    user: {
      additionalFields: {
        appUserId: { type: 'number', required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (created) => {
            const { id } = await users.claimUser({
              email: created.email,
              name: created.name,
              picture: created.image ?? undefined,
            });
            return { data: { ...created, appUserId: id } };
          },
        },
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'github'],
      },
    },
    socialProviders: {
      google: config.google,
      ...(config.github ? { github: config.github } : {}),
    },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: '/login',
        consentPage: '/oauth/consent',
        resource: MCP_RESOURCE,
        scopes: ['openid', SCOPE_READ, SCOPE_WRITE],
      }),
      cimd({
        fetchClientMetadataResource: metadata.fetchResource,
        metadataProfile: 'mcp-2026-07-28',
      }),
    ],
  });
}

/** The auth instance of this app. */
export type Auth = ReturnType<typeof build>;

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
