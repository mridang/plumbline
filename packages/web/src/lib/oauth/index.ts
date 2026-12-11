/**
 * @packageDocumentation
 *
 * Sign-in and an OAuth server, as a thin layer over Better Auth. An app gives
 * the library its database and tables, its scopes, its site URL, its sign-in
 * providers, the pages people are sent to, how client metadata documents are
 * read, and an optional hook that runs when someone first signs up. The library
 * then serves sign-in, sessions and the OAuth endpoints an assistant uses. It
 * names nothing of the app, so the same code runs in every app.
 *
 * ```ts
 * import { OAuth } from '@/lib/oauth';
 *
 * const auth = new OAuth({
 *   name: 'Example',
 *   baseUrl: 'https://app.example',
 *   secret: process.env.AUTH_SECRET,
 *   database: db,
 *   schema: authTables,
 *   providers: { google: { clientId, clientSecret } },
 *   scopes: ['openid', 'notes:read'],
 *   resource: 'https://app.example/mcp',
 *   pages: { login: '/login', consent: '/oauth/consent' },
 *   clientMetadata: { fetchResource, profile: 'mcp-2026-07-28' },
 * });
 *
 * // A route file serves the instance: auth.instance.handler(request)
 * ```
 */

export { OAuth, createAuth } from './server';
export type { OAuthInstance } from './server';
export type {
  OAuthClientMetadata,
  OAuthConfig,
  OAuthDatabase,
  OAuthPages,
  OAuthProvider,
  OAuthSchema,
  OAuthUserField,
  OAuthUserFields,
  SignUp,
} from './config';
