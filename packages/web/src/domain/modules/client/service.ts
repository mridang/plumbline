/**
 * @packageDocumentation
 *
 * Everything the app says to GitHub as a client. {@link GithubApiClient} acts
 * as the GitHub App (an installation's REST client, with a fresh token) and as
 * a person who signed in (their token, who they are, the repositories they
 * reach); the clients of `@/lib/github` answer with results, and this turns a
 * failure into the exception the flows handle. {@link GitHubOAuthClient} is
 * the server-side OAuth step: the authorization address, the code exchange
 * and the "who am I" call. Both run on the Worker, so the client secret never
 * reaches a browser, and the OAuth client never throws for an HTTP or decode
 * error: it returns a result and leaves the decision to its caller.
 */

import {
  AccessiblePage,
  GitHubAppClient,
  GitHubClient,
  GitHubError,
  InstallationsPage,
  JsonClient,
} from '@/lib/github';
import { GitHubUserResponseModel, TokenResponseModel } from './model';
import type { Result } from '@/lib/github';
import type {
  AuthUrlParams,
  ExchangeCodeRequest,
  GitHubConfig,
  GitHubIdentity,
  GitHubOAuthCredentials,
  GitHubUserResponse,
  TokenResponse,
} from './model';

/** Talks to GitHub as the app and as a signed-in person. */
export class GithubApiClient {
  readonly #fetcher: typeof fetch;

  /**
   * Make the client.
   *
   * @param config - the app's settings, or null when GitHub integration is not set up here
   * @param fetcher - the `fetch` to use
   */
  public constructor(
    public readonly config: GitHubConfig | null,
    fetcher: typeof fetch,
  ) {
    this.#fetcher = fetcher;
  }

  /** The app's settings. Throws when GitHub integration is not set up. */
  #config(): GitHubConfig {
    if (this.config === null) {
      throw new Error('GitHub integration is not set up.');
    }
    return this.config;
  }

  /**
   * The REST client of one installation of the app, acting with a fresh token.
   *
   * @param installationId - the installation
   * @returns the client
   */
  public async installationClient(
    installationId: number,
  ): Promise<GitHubClient> {
    const token = await new GitHubAppClient(
      this.#config(),
      this.#fetcher,
    ).installationToken(installationId);
    if (!token.ok) {
      throw new GitHubError(
        `GitHub refused an installation token (${token.status ?? 'no answer'})`,
        token.status ?? 0,
      );
    }
    return new GitHubClient(token.value.token, this.#fetcher);
  }

  /**
   * Trade the code GitHub sent back for the person's access token.
   *
   * @param code - the code
   * @returns the token
   */
  public async userToken(code: string): Promise<string> {
    const result = await new GitHubOAuthClient(
      this.#config(),
      this.#fetcher,
    ).exchangeCode({
      code,
    });
    if (!result.ok) {
      throw new Error(
        `GitHub refused the sign-in code (${result.status ?? 'no answer'})`,
      );
    }
    return result.value.access_token;
  }

  /**
   * Who the person behind a token is, and the installations they can reach.
   *
   * @param token - the person's access token
   * @returns their identity
   */
  public async identify(token: string): Promise<GitHubIdentity> {
    const rest = new GitHubClient(token, this.#fetcher);
    const [user, installations] = await Promise.all([
      new GitHubOAuthClient(this.#config(), this.#fetcher).getUserInfo(token),
      rest.list(
        '/user/installations',
        InstallationsPage.schema,
        (page) => page.installations,
      ),
    ]);
    if (!user.ok) {
      throw new GitHubError(
        `GitHub refused to say who the person is (${user.status ?? 'no answer'})`,
        user.status ?? 0,
      );
    }
    return {
      id: user.value.id,
      login: user.value.login,
      name: user.value.name ?? null,
      picture: user.value.avatar_url ?? null,
      installations: installations.map((installation) => ({
        id: installation.id,
        account: installation.account?.login ?? user.value.login,
      })),
    };
  }

  /**
   * The full names of the repositories of `installations` that the person can
   * reach, archived ones left out.
   *
   * @param token - the person's access token
   * @param installations - the installations to read
   * @returns the repositories
   */
  public async accessibleRepositories(
    token: string,
    installations: readonly { readonly id: number }[],
  ): Promise<string[]> {
    const rest = new GitHubClient(token, this.#fetcher);
    const lists = await Promise.all(
      installations.map(async (installation) =>
        rest.list(
          `/user/installations/${installation.id}/repositories`,
          AccessiblePage.schema,
          (page) => page.repositories,
        ),
      ),
    );
    return [
      ...new Set(
        lists
          .flat()
          .filter((repo) => !repo.archived)
          .map((repo) => repo.full_name),
      ),
    ];
  }
}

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
