/**
 * @packageDocumentation
 *
 * Builds the Better Auth instance from an {@link OAuthConfig}: sign-in with the
 * configured providers, the sessions they start, and the OAuth server that
 * assistants connect to (`mcp()` with client metadata documents, and `jwt()` for
 * the tokens). The library's own tables are the ones the config names; the
 * library adds no tables and no routes of its own.
 */

import { cimd } from '@better-auth/cimd';
import { mcp } from '@better-auth/mcp';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { jwt } from 'better-auth/plugins';
import type { OAuthConfig, OAuthUserFields } from './config';

/**
 * The options of the `mcp()` plugin for a configuration.
 *
 * @param config - what the OAuth server is built from
 * @returns the plugin options
 */
export function mcpOptions<Fields extends OAuthUserFields>(
  config: Readonly<OAuthConfig<Fields>>,
) {
  return {
    loginPage: config.pages.login,
    consentPage: config.pages.consent,
    resource: config.resource,
    scopes: [...config.scopes],
    // Off by default, so an app that does not ask for it gets no /oauth2/register.
    // MCP clients register without a session, so an app that enables it allows
    // unauthenticated registration too.
    allowDynamicClientRegistration: config.dynamicClientRegistration ?? false,
    allowUnauthenticatedClientRegistration:
      config.dynamicClientRegistration ?? false,
    // Many native clients omit application_type. "infer" takes such a client to
    // be native when a redirect URI is a loopback http or app-scheme address, and
    // web otherwise, so web-client redirect rules stay as they were.
    clientRegistrationDefaultApplicationType: 'infer' as const,
  };
}

/**
 * Build the Better Auth instance for a configuration.
 *
 * @param config - what the OAuth server is built from
 * @returns the instance
 */
export function createAuth<Fields extends OAuthUserFields>(
  config: Readonly<OAuthConfig<Fields>>,
) {
  return betterAuth({
    appName: config.name,
    baseURL: config.baseUrl,
    // Only passed when set, so Better Auth's own default path applies otherwise.
    ...(config.basePath === undefined ? {} : { basePath: config.basePath }),
    secret: config.secret,
    database: drizzleAdapter(config.database, {
      provider: 'sqlite',
      schema: config.schema,
    }),
    disabledPaths: ['/token'],
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    user: { additionalFields: config.userFields },
    databaseHooks: {
      user: {
        create: {
          before: async (created) => {
            const extra = await config.onSignUp?.(created);
            return { data: { ...created, ...extra } };
          },
        },
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: [...config.trustedProviders],
      },
    },
    // Behind Cloudflare the visitor's address is in cf-connecting-ip; the default,
    // x-forwarded-for, can hold a client-set value and put visitors in one bucket.
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    socialProviders: config.providers,
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp(mcpOptions(config)),
      cimd({
        fetchClientMetadataResource: config.clientMetadata.fetchResource,
        metadataProfile: config.clientMetadata.profile,
      }),
    ],
  });
}

/**
 * The Better Auth instance an {@link OAuth} server hands out, for a set of user fields.
 *
 * @typeParam Fields - the extra user columns
 */
export type OAuthInstance<Fields extends OAuthUserFields = OAuthUserFields> =
  ReturnType<typeof createAuth<Fields>>;

/**
 * The OAuth library: sign-in and the OAuth server, configured once.
 *
 * @typeParam Fields - the extra user columns
 */
export class OAuth<Fields extends OAuthUserFields = OAuthUserFields> {
  /**
   *
   */
  readonly #instance: OAuthInstance<Fields>;

  /**
   * Build the server.
   *
   * @param config - what the server is built from
   */
  public constructor(config: Readonly<OAuthConfig<Fields>>) {
    this.#instance = createAuth(config);
  }

  /**
   * The Better Auth instance, the one object that serves sign-in and the OAuth
   * endpoints.
   *
   * @returns the instance
   */
  public get instance(): OAuthInstance<Fields> {
    return this.#instance;
  }
}
