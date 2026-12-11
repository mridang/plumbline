/**
 * @packageDocumentation
 *
 * Server-side GitHub OAuth client, built on {@link JsonClient}: build the
 * authorization URL, trade a code for a user token, and read who the person
 * is. It runs on the Worker, so the client secret never reaches a browser.
 *
 * Each network method returns a {@link Result} and never throws for an HTTP or
 * decode error; turning a failure into an exception is the domain's job.
 */

import { JsonClient } from '@/lib/github';
import { GitHubUserResponseModel, TokenResponseModel } from './models';
import type {
  ExchangeCodeRequest,
  GitHubUserResponse,
  TokenResponse,
} from './models';
import type { Result } from '@/lib/github';

/** Where people are sent to approve the request. */
const AUTH_ENDPOINT = 'https://github.com/login/oauth/authorize';
/** Where codes are traded for access tokens. */
const TOKEN_ENDPOINT = 'https://github.com/login/oauth/access_token';
/** Who the person behind an access token is. */
const USER_ENDPOINT = 'https://api.github.com/user';

/**
 * The configured client secret, or a clear error when one is needed but unset.
 *
 * @param credentials - what the app is registered with
 * @returns the secret
 */
function secretOf(credentials: GitHubOAuthCredentials): string {
  const secret = credentials.clientSecret;
  if (!secret) {
    throw new Error('clientSecret is required for a token exchange');
  }
  return secret;
}

/** The client credentials a GitHub OAuth app is registered with. */
export interface GitHubOAuthCredentials {
  /** The app's client id. */
  readonly clientId: string;
  /** Needed only for the token exchange, not for building an authorization URL. */
  readonly clientSecret?: string;
}

/** Where to send people, and what to match when they come back. */
interface AuthUrlParams {
  /** The address GitHub sends the person back to. */
  readonly redirectUri: string;
  /** The one-time value the callback validates. */
  readonly state: string;
}

/**
 * Server-side GitHub OAuth client for one registered app. Build it with the
 * app's credentials (and, in tests, an injected `fetcher`) and use it to build
 * authorization URLs, trade codes for tokens and read who the person is.
 */
export class GitHubOAuthClient {
  /** What the app is registered with. */
  readonly #credentials: GitHubOAuthCredentials;
  /** The client every call goes through. */
  readonly #http: JsonClient;

  /**
   * Make a client for one registered app.
   *
   * @param credentials - the app's client id and secret
   * @param fetcher - the `fetch` to use; resolved lazily, so a test that swaps the global one takes effect
   */
  constructor(credentials: GitHubOAuthCredentials, fetcher?: typeof fetch) {
    this.#credentials = credentials;
    this.#http = new JsonClient(
      '',
      fetcher ?? (async (input, init) => fetch(input, init)),
    );
  }

  /**
   * Build the GitHub authorization URL to redirect the person to.
   *
   * @param params - the return address and the one-time state
   * @returns the address to redirect to
   */
  authUrl(params: AuthUrlParams): string {
    const query = new URLSearchParams({
      client_id: this.#credentials.clientId,
      redirect_uri: params.redirectUri,
      state: params.state,
    });
    return `${AUTH_ENDPOINT}?${query}`;
  }

  /**
   * Exchange an authorization code for an access token.
   *
   * @param request - the code, and the return address it was asked for with
   * @returns the token, or why not
   */
  async exchangeCode(
    request: ExchangeCodeRequest,
  ): Promise<Result<TokenResponse>> {
    return this.#http.request(
      {
        path: TOKEN_ENDPOINT,
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            client_id: this.#credentials.clientId,
            client_secret: secretOf(this.#credentials),
            code: request.code,
            ...(request.redirectUri
              ? { redirect_uri: request.redirectUri }
              : {}),
          }),
        },
      },
      TokenResponseModel.schema,
    );
  }

  /**
   * Fetch the signed-in person's identity.
   *
   * @param accessToken - the person's access token
   * @returns who they are, or why not
   */
  async getUserInfo(accessToken: string): Promise<Result<GitHubUserResponse>> {
    return this.#http.request(
      {
        path: USER_ENDPOINT,
        init: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'plumbline',
          },
        },
      },
      GitHubUserResponseModel.schema,
    );
  }
}
