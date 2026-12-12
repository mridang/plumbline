/**
 * @packageDocumentation
 *
 * What the GitHub module needs from outside it: the client that talks to
 * GitHub as the App and as a signed-in person. The composition root satisfies
 * the port with the client module's service, so this module imports no other
 * module.
 */

import type { GitHubClient } from '@/lib/github';

/** The GitHub App's settings, as far as the rest of the app reads them. */
export interface AppConfig {
  /** The app's numeric id. */
  readonly appId: string;
  /** The app's URL name, as in `github.com/apps/<slug>`. */
  readonly slug: string;
  /** The app's OAuth client id. */
  readonly clientId: string;
  /** The app's OAuth client secret. */
  readonly clientSecret: string;
  /** The app's private key. */
  readonly privateKey: string;
  /** The secret GitHub signs webhook deliveries with. */
  readonly webhookSecret: string;
}

/** Who a GitHub person is, and where the app is installed for them. */
export interface GithubIdentity {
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
export interface GithubApi {
  /** The app's settings, or null when GitHub is not set up here. */
  readonly config: AppConfig | null;
  /**
   * A client that acts as the app on one installation.
   *
   * @param installationId - the installation
   * @returns the client
   */
  installationClient(installationId: number): Promise<GitHubClient>;
  /**
   * Trade the code GitHub sent back for the person's token.
   *
   * @param code - the code
   * @returns the token
   */
  userToken(code: string): Promise<string>;
  /**
   * Who the person behind a token is.
   *
   * @param token - the person's token
   * @returns their identity
   */
  identify(token: string): Promise<GithubIdentity>;
  /**
   * The repositories of some installations that the person can reach.
   *
   * @param token - the person's token
   * @param installations - the installations to read
   * @returns the full names of the repositories
   */
  accessibleRepositories(
    token: string,
    installations: readonly { readonly id: number }[],
  ): Promise<string[]>;
}
