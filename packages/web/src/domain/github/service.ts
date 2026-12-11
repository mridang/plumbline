/**
 * @packageDocumentation
 *
 * Everything the GitHub App does for plumbline: talking to GitHub as the app,
 * linking a person's GitHub account, reading a person's repositories and
 * settling their sites, finding where a repository is deployed, and taking in
 * the deliveries GitHub sends. The service needs the suite (to read a
 * repository's configuration and to run the checks of a deployment) and the
 * suite needs the service, so the suite is handed over as a function that is
 * only called once a delivery or a sync arrives.
 */

import { DeploymentDetector } from './sync/detector';
import { GithubApiClient } from './api-client';
import { GithubDeliveryService } from './delivery';
import { GithubSignInRepository } from './repositories/sign-in';
import { DeployGapRepository } from './repositories/deploy-gaps';
import { DisabledRepository } from './repositories/disabled';
import { GithubRepository } from './repositories/links';
import { GithubSyncService } from './sync/sync';
import { RepoName } from './repo-name';
import { SiteReconciler } from './sync/reconciler';
import type { SyncAllResult, SyncResult } from './sync/sync';
import type { GithubSuite } from './delivery';
import type { GitHubIdentity } from './api-client';
import type { Database } from '@/domain/db';
import type { SuiteRepository } from '@/domain/suite';
import type { DomainsService } from '@/domain/modules/domains';
import type { Origin } from '@/lib/core';
import type { GitHubConfig } from './config';

/** What the GitHub App is built from. */
export interface GithubDependencies {
  /** The database the sign-in link is read from. */
  readonly db: Database;
  /** The suite's stored runs and deliveries, once the suite has been built. */
  readonly suiteRuns: () => SuiteRepository;
  /** Reads host names. */
  readonly domains: DomainsService;
  /** The app's settings, or null when GitHub is not set up here. */
  readonly config: GitHubConfig | null;
  /** The `fetch` GitHub is called with. */
  readonly fetcher: typeof fetch;
  /** The suite, once it has been built. */
  readonly suite: () => GithubSuite;
  /** The queue of scan jobs, when the Worker has one. */
  readonly queue: () => Parameters<GithubSuite['enqueueScan']>[0];
  /** Works out this site's origin. */
  readonly origins: Origin;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}

/** The GitHub App of plumbline. */
export class GithubService {
  /** What is known of the person's GitHub link. */
  public readonly links: GithubRepository;
  /** Which repositories are switched off. */
  public readonly disabled: DisabledRepository;
  /** The deployments that named no address. */
  public readonly deployGaps: DeployGapRepository;
  readonly #api: GithubApiClient;
  readonly #signIn: GithubSignInRepository;
  readonly #reconciler: SiteReconciler;
  readonly #detector: DeploymentDetector;
  readonly #sync: GithubSyncService;
  readonly #deliveries: GithubDeliveryService;
  readonly #repoNames = new RepoName();

  /**
   * Make the service.
   *
   * @param deps - what the GitHub App is built from
   */
  public constructor(deps: GithubDependencies) {
    this.#api = new GithubApiClient(deps.config, deps.fetcher);
    this.#signIn = new GithubSignInRepository(deps.db);
    this.links = new GithubRepository(deps.db);
    this.disabled = new DisabledRepository(deps.db, this.links);
    this.deployGaps = new DeployGapRepository(deps.db);
    this.#reconciler = new SiteReconciler(deps.domains.repository);
    this.#detector = new DeploymentDetector(deps.domains);
    this.#sync = new GithubSyncService(
      this.links,
      deps.domains.repository,
      this.#reconciler,
      this.#detector,
      this.#api,
      {
        loadConfig: async (...args) => deps.suite().loadConfig(...args),
      },
    );
    this.#deliveries = new GithubDeliveryService({
      suite: deps.suite,
      queue: deps.queue,
      github: this.links,
      disabled: this.disabled,
      suiteRuns: deps.suiteRuns,
      deployments: this.#detector,
      githubReader: this.#sync,
      githubApi: this.#api,
      origins: deps.origins,
      runInBackground: deps.background,
    });
  }

  /** The app's settings, or null when GitHub integration is not set up here. */
  public get config(): GitHubConfig | null {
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
  ): ReturnType<GithubApiClient['installationClient']> {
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
  public async identify(token: string): Promise<GitHubIdentity> {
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
   * Whether the person signed in with GitHub, and so has no Google account.
   *
   * @param uid - the person's id
   * @returns whether GitHub is their only sign-in
   */
  public async signedInWithGithub(uid: number): Promise<boolean> {
    return this.#signIn.signedInWithGithub(uid);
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

  /**
   * Whether a host belongs to a package registry or an app store, which is
   * never the site of a repository.
   *
   * @param host - the host
   * @returns whether it is one
   */
  public isRegistryHost(host: string): boolean {
    return this.#detector.isRegistryHost(host);
  }

  /**
   * Whether a site is one a deployment or the file named, which outranks a fallback.
   *
   * @param site - the site
   * @returns whether it is
   */
  public isRealSite(site: Parameters<SiteReconciler['isReal']>[0]): boolean {
    return this.#reconciler.isReal(site);
  }

  /**
   * Bring the person's sites of a repository in line with what is known.
   *
   * @param userId - the person's id
   * @param repo - the repository
   * @param known - what the sources name
   * @returns what was added and removed
   */
  public async reconcileSites(
    userId: number,
    repo: string,
    known: Parameters<SiteReconciler['reconcile']>[2],
  ): ReturnType<SiteReconciler['reconcile']> {
    return this.#reconciler.reconcile(userId, repo, known);
  }

  /**
   * Read one installation as the app and store what was found.
   *
   * @param userId - the person's id
   * @param installationId - the installation
   * @returns what was read
   */
  public async syncAsApp(
    userId: number,
    installationId: number,
  ): Promise<SyncResult> {
    return this.#sync.syncAsApp(userId, installationId);
  }

  /**
   * Read an installation's repositories with a client and store what was found.
   *
   * @param userId - the person's id
   * @param installationId - the installation
   * @param api - the installation's client
   * @returns what was read
   */
  public async syncInstallation(
    userId: number,
    installationId: number,
    api: Parameters<GithubSyncService['syncInstallation']>[2],
  ): Promise<SyncResult> {
    return this.#sync.syncInstallation(userId, installationId, api);
  }

  /**
   * Read every installation the person owns. A failing one is skipped, not fatal.
   *
   * @param userId - the person's id
   * @returns what was read
   */
  public async syncAll(userId: number): Promise<SyncAllResult> {
    return this.#sync.syncAll(userId);
  }

  /** The webhook secret of the app; none means webhooks are not set up here. */
  public get webhookSecret(): string | undefined {
    return this.#deliveries.secret;
  }

  /**
   * An installation: forgotten when it was removed, otherwise read again when it changed.
   *
   * @param call - what GitHub sent
   */
  public async installation(
    call: Parameters<GithubDeliveryService['installation']>[0],
  ): Promise<void> {
    await this.#deliveries.installation(call);
  }

  /**
   * A successful deployment: check the sites it put live, or the preview.
   *
   * @param call - what GitHub sent
   */
  public async deploymentStatus(
    call: Parameters<GithubDeliveryService['deploymentStatus']>[0],
  ): Promise<void> {
    await this.#deliveries.deploymentStatus(call);
  }

  /**
   * An issue a person closed, reopened or deleted.
   *
   * @param call - what GitHub sent
   */
  public async issues(
    call: Parameters<GithubDeliveryService['issues']>[0],
  ): Promise<void> {
    await this.#deliveries.issues(call);
  }

  /**
   * Everything else that is about an installation.
   *
   * @param call - what GitHub sent
   */
  public async other(
    call: Parameters<GithubDeliveryService['other']>[0],
  ): Promise<void> {
    await this.#deliveries.other(call);
  }
}
