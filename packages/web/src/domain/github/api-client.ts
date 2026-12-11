/**
 * @packageDocumentation
 *
 * What the app does with the GitHub clients (`@/lib/github`, and the OAuth client of `./oauth`): the clients
 * answer with results, and this turns a failure into the exception the flows
 * handle, joins the person's identity from the two calls it takes, and makes the
 * REST client of an installation.
 */

import {
  AccessiblePageSchema,
  GitHubAppClient,
  GitHubClient,
  GitHubError,
  InstallationsPageSchema,
} from '@/lib/github';
import { GitHubOAuthClient } from './oauth/client';
import type { GitHubConfig } from './config';

/** Who a GitHub person is, and where the app is installed for them. */
export interface GitHubIdentity {
  readonly id: number;
  readonly login: string;
  readonly name: string | null;
  readonly picture: string | null;
  readonly installations: readonly {
    readonly id: number;
    readonly account: string;
  }[];
}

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
        InstallationsPageSchema,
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
          AccessiblePageSchema,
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
