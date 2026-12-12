/**
 * @packageDocumentation
 *
 * What the app knows of a person's GitHub: the account they connected, the
 * installations of the App they own and the repositories read from them
 * ({@link GithubService.links}), plus the few questions about the App and
 * about repository names that the pages and flows ask. Talking to GitHub is
 * the client's job and reaches this service through a port; the deliveries,
 * the deployment detector and the sync are their own modules.
 */

import { GithubRepository } from './repository';
import { RepoName } from './model';
import type { Database } from '@/lib/cloudflare';
import type { AppConfig, GithubApi, GithubIdentity } from './ports';
import type { GitHubClient } from '@/lib/github';

/** What the service is built from. */
export interface GithubDependencies {
  /** The database the links, installations and repositories are kept in. */
  readonly db: Database;
  /** Talks to GitHub as the App and as a signed-in person. */
  readonly api: GithubApi;
}

/**
 * The GitHub side of a person's account: their link, their installations and
 * repositories, and the App's identity.
 */
export class GithubService {
  /** What is known of the person's GitHub link. */
  public readonly links: GithubRepository;
  readonly #api: GithubApi;
  readonly #repoNames = new RepoName();

  /**
   * Make the service.
   *
   * @param deps - what it is built from
   */
  public constructor(deps: GithubDependencies) {
    this.#api = deps.api;
    this.links = new GithubRepository(deps.db);
  }

  /** The app's settings, or null when GitHub integration is not set up here. */
  public get config(): AppConfig | null {
    return this.#api.config;
  }

  /**
   * A client that acts as the app on one installation.
   *
   * @param installationId - the installation
   * @returns the client
   */
  public async installationClient(
    installationId: number,
  ): Promise<GitHubClient> {
    return this.#api.installationClient(installationId);
  }

  /**
   * Trade the code of a sign-in for the person's token.
   *
   * @param code - the code GitHub sent back
   * @returns the token
   */
  public async userToken(code: string): Promise<string> {
    return this.#api.userToken(code);
  }

  /**
   * Who a token belongs to and which installations they can reach.
   *
   * @param token - the person's token
   * @returns their identity
   */
  public async identify(token: string): Promise<GithubIdentity> {
    return this.#api.identify(token);
  }

  /**
   * The repositories a person can see through their installations.
   *
   * @param token - the person's token
   * @param installations - the installations they can reach
   * @returns the full names of the repositories
   */
  public async accessibleRepositories(
    token: string,
    installations: readonly { readonly id: number }[],
  ): Promise<string[]> {
    return this.#api.accessibleRepositories(token, installations);
  }

  /**
   * The repositories a person can reach through the app, read from their token.
   *
   * @param token - the person's token
   * @returns the full names of the repositories
   */
  public async reachableRepositories(token: string): Promise<string[]> {
    const identity = await this.identify(token);
    return this.accessibleRepositories(token, identity.installations);
  }

  /**
   * A repository's name as `owner/name`, or null when it cannot be one.
   *
   * @param owner - the owner from the path
   * @param name - the repository's name from the path
   * @returns the full name
   */
  public repoName(owner: string, name: string): string | null {
    return this.#repoNames.of(owner, name);
  }
}
