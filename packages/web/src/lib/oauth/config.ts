/**
 * @packageDocumentation
 *
 * What the OAuth library is configured with. Nothing in the library names an
 * app: the database and its tables, the scopes, the site, the sign-in
 * providers, the pages people are sent to and the hook that runs when someone
 * first signs up all come in here.
 */

import type { cimd } from '@better-auth/cimd';
import type { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { betterAuth } from 'better-auth';

/** The database Better Auth stores its tables in, as the Drizzle adapter takes it. */
export type OAuthDatabase = Parameters<typeof drizzleAdapter>[0];

/** The tables Better Auth reads and writes, by name, as the Drizzle adapter takes them. */
export type OAuthSchema = NonNullable<
  Parameters<typeof drizzleAdapter>[1]
>['schema'];

/** An extra column on the sign-in user, such as a link to the app's own row. */
export type OAuthUserField = NonNullable<
  NonNullable<
    NonNullable<Parameters<typeof betterAuth>[0]>['user']
  >['additionalFields']
>[string];

/** Extra columns on the sign-in user, by name. */
export type OAuthUserFields = Readonly<Record<string, OAuthUserField>>;

/** The client registration of one sign-in provider (Google, GitHub, …). */
export interface OAuthProvider {
  /** The provider's client id. */
  readonly clientId: string;
  /** The provider's client secret. */
  readonly clientSecret: string;
  /** The callback URL sent to the provider, when it is not the library's own path. */
  readonly redirectURI?: string;
}

/** The pages Better Auth sends people to, by their path. */
export interface OAuthPages {
  /** Where people sign in, when a flow needs it. */
  readonly login: string;
  /** Where a person approves an assistant's request. */
  readonly consent: string;
}

/** What a sign-up hook is told about the person who just signed up. */
export interface SignUp {
  /** The email address the provider gave. */
  readonly email: string;
  /** The person's name. */
  readonly name: string;
  /** The person's picture, when the provider has one. */
  readonly image?: string | null;
}

/**
 * How the library reads an assistant's client metadata document, and which
 * profile of it is accepted.
 */
export interface OAuthClientMetadata {
  /** Fetches a metadata document from a public address; the library never fetches one itself. */
  readonly fetchResource: NonNullable<
    Parameters<typeof cimd>[0]
  >['fetchClientMetadataResource'];
  /** The version of the metadata profile the server speaks. */
  readonly profile: NonNullable<
    NonNullable<Parameters<typeof cimd>[0]>['metadataProfile']
  >;
}

/**
 * What the OAuth library is built from. `Fields` is the set of extra user
 * columns, kept as a type so the user an instance returns still has them.
 *
 * @typeParam Fields - the extra user columns
 */
export interface OAuthConfig<Fields extends OAuthUserFields = OAuthUserFields> {
  /** The name shown to people on the sign-in pages. */
  readonly name: string;
  /** The public origin of the site, which is the issuer of its tokens. */
  readonly baseUrl: string;
  /** The secret that signs sessions and cookies. */
  readonly secret: string;
  /** The database the tables live in. */
  readonly database: OAuthDatabase;
  /** The tables, as Better Auth expects them. */
  readonly schema: OAuthSchema;
  /** The sign-in providers, by name. */
  readonly providers: Readonly<Record<string, OAuthProvider>>;
  /** The providers whose accounts may be linked to a person's existing account by email. */
  readonly trustedProviders: readonly string[];
  /**
   * The path Better Auth serves its endpoints under, such as `/api/auth`. Left
   * out, Better Auth's own default applies.
   */
  readonly basePath?: string;
  /**
   * Whether an assistant may register its own client at `/oauth2/register`
   * (RFC 7591). Off unless an app turns it on; clients that publish a metadata
   * document need no registration.
   *
   * @default false
   */
  readonly dynamicClientRegistration?: boolean;
  /** The scopes the OAuth server offers, besides what the library adds itself. */
  readonly scopes: readonly string[];
  /** The protected resource an access token is issued for. */
  readonly resource: string;
  /** The pages people are sent to. */
  readonly pages: OAuthPages;
  /** How client metadata documents are read. */
  readonly clientMetadata: OAuthClientMetadata;
  /** Extra columns on the sign-in user, by name; `{}` when there are none. */
  readonly userFields: Fields;
  /**
   * Runs once, before a new sign-in user is stored. What it returns is stored
   * with the user, such as a link to the app's own row.
   */
  readonly onSignUp?: (
    user: SignUp,
  ) => Promise<Readonly<Record<string, unknown>>>;
}
