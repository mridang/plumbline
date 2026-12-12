/**
 * @packageDocumentation
 *
 * What the GitHub client is configured with and what it answers: the GitHub
 * App's settings, read once from the Worker's environment, the identity of a
 * person who signed in with GitHub, and the validated shapes of the two
 * answers the OAuth endpoints give. The App is off until every setting is
 * present: a deployment without one simply does not offer GitHub, and nothing
 * else about the site changes, so the reader returns `null` rather than a
 * half-filled object.
 */

import { z } from 'zod';
import { Model } from '@/lib/core';

/** What the app needs to act as the GitHub App and as a person signing in. */
export interface GitHubConfig {
  /** The app's numeric id (signs the JWT that mints installation tokens). */
  readonly appId: string;
  /** The app's URL name, as in `github.com/apps/<slug>`. */
  readonly slug: string;
  /** The app's OAuth client id (proves who a GitHub user is). */
  readonly clientId: string;
  /** The app's OAuth client secret. */
  readonly clientSecret: string;
  /** The app's private key (PKCS#1 or PKCS#8 PEM). */
  readonly privateKey: string;
  /** The secret GitHub signs webhook deliveries with. */
  readonly webhookSecret: string;
}

/** The environment names the settings come from. */
export interface GitHubEnv {
  /** The app's numeric id. */
  readonly GITHUB_APP_ID?: string;
  /** The app's URL name. */
  readonly GITHUB_APP_SLUG?: string;
  /** The app's OAuth client id. */
  readonly GITHUB_CLIENT_ID?: string;
  /** The app's OAuth client secret. */
  readonly GITHUB_CLIENT_SECRET?: string;
  /** The app's private key. */
  readonly GITHUB_PRIVATE_KEY?: string;
  /** The secret GitHub signs webhook deliveries with. */
  readonly GITHUB_WEBHOOK_SECRET?: string;
}

/** Who a GitHub person is, and where the app is installed for them. */
export interface GitHubIdentity {
  /** GitHub's numeric id of the person. */
  readonly id: number;
  /** Their login name. */
  readonly login: string;
  /** Their display name, when they set one. */
  readonly name: string | null;
  /** The address of their avatar, when they have one. */
  readonly picture: string | null;
  /** The installations of the app they can reach, each with the account that holds it. */
  readonly installations: readonly {
    readonly id: number;
    readonly account: string;
  }[];
}

/** The client credentials a GitHub OAuth app is registered with. */
export interface GitHubOAuthCredentials {
  /** The app's client id. */
  readonly clientId: string;
  /** Needed only for the token exchange, not for building an authorization URL. */
  readonly clientSecret?: string;
}

/** Where to send people, and what to match when they come back. */
export interface AuthUrlParams {
  /** The address GitHub sends the person back to. */
  readonly redirectUri: string;
  /** The one-time value the callback validates. */
  readonly state: string;
}

/**
 * Reads the GitHub App settings out of the Worker's environment, so the rest
 * of the app asks one question, "is GitHub set up here?", instead of checking
 * six variables.
 */
export class GitHubSettings {
  /**
   * The settings, or null when any is missing.
   *
   * @param env - the Worker's environment
   * @returns the settings, or `null`
   */
  public readGitHubConfig(env: Readonly<GitHubEnv>): GitHubConfig | null {
    const {
      GITHUB_APP_ID: appId,
      GITHUB_APP_SLUG: slug,
      GITHUB_CLIENT_ID: clientId,
      GITHUB_CLIENT_SECRET: clientSecret,
      GITHUB_PRIVATE_KEY: privateKey,
      GITHUB_WEBHOOK_SECRET: webhookSecret,
    } = env;
    if (!appId || !slug || !clientId) {
      return null;
    }
    if (!clientSecret || !privateKey || !webhookSecret) {
      return null;
    }
    return { appId, slug, clientId, clientSecret, privateKey, webhookSecret };
  }
}

/** The token GitHub hands back for an authorization code. */
export class TokenResponseModel extends Model({
  access_token: z.string(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
}) {}

/** The validated answer to a code exchange. */
export type TokenResponse = z.infer<typeof TokenResponseModel.schema>;

/** Who the person behind an access token is. */
export class GitHubUserResponseModel extends Model({
  id: z.number().int(),
  login: z.string(),
  name: z.string().nullish(),
  avatar_url: z.string().nullish(),
}) {}

/** The validated answer to the "who am I" call. */
export type GitHubUserResponse = z.infer<typeof GitHubUserResponseModel.schema>;

/**
 * What trading an authorization code for a token needs; the redirect address
 * only when the code was asked for with one.
 */
export class ExchangeCodeRequestModel extends Model({
  code: z.string(),
  redirectUri: z.string().optional(),
}) {}

/** The validated input of a code exchange. */
export type ExchangeCodeRequest = z.infer<
  typeof ExchangeCodeRequestModel.schema
>;
