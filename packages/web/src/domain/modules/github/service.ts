/**
 * @packageDocumentation
 *
 * Everything the GitHub App does for plumbline: talking to GitHub as the app,
 * linking a person's GitHub account, reading a person's repositories, finding
 * where a repository is deployed, and taking in the deliveries GitHub sends.
 * What a delivery or a sync does to other subjects (queueing a scan, reading a
 * configuration file, following an issue, settling sites) comes in through
 * ports, which are only called once a delivery or a sync arrives.
 */

import { DeploymentClassifier } from './deployment';
import { DeploymentDetector } from './sync/detector';
import { GithubApiClient } from './api-client';
import { GithubDeliveryService } from './delivery';
import { GithubRepository } from './repositories/links';
import { GithubSyncService } from './sync/sync';
import { RepoName } from './repo-name';
import { DeliveryRepository } from './repositories/deliveries';
import type { InstallationReading } from './sync/sync';
import type {
  ConfigReader,
  DeploymentJobs,
  HostReader,
  InstallationReads,
  IssueEvents,
  RepoSwitches,
} from './ports';
import type { SiteAddressCheck } from './deployment';
import type { GitHubIdentity } from './api-client';
import type { Database } from '@/lib/cloudflare';
import type { GitHubClient } from '@/lib/github';
import type { Origin } from '@/lib/core';
import type { GitHubConfig } from './config';

/** What the GitHub App is built from. */
export interface GithubDependencies {
  /** The database the sign-in link is read from. */
  readonly db: Database;
  /** Whether a repository's checks are off. */
  readonly disabled: RepoSwitches;
  /** Reads host names. */
  readonly hosts: HostReader;
  /** Tells which addresses can be a site. */
  readonly addresses: SiteAddressCheck;
  /** Reads a repository's configuration file. */
  readonly configs: ConfigReader;
  /** The app's settings, or null when GitHub is not set up here. */
  readonly config: GitHubConfig | null;
  /** The `fetch` GitHub is called with. */
  readonly fetcher: typeof fetch;
  /** Leaves the jobs deliveries start. */
  readonly jobs: DeploymentJobs;
  /** Follows what people do to the issues of the app. */
  readonly issueEvents: IssueEvents;
  /** Reads an installation again when it changed. */
  readonly rereads: InstallationReads;
  /** Works out this site's origin. */
  readonly origins: Origin;
  /** Runs work after the response has been sent. */
  readonly background: (work: Promise<unknown>) => void;
}

/** The GitHub App of plumbline. */
export class GithubService {
  /** What is known of the person's GitHub link. */
  public readonly links: GithubRepository;
  readonly #api: GithubApiClient;
  readonly #classifier: DeploymentClassifier;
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
    this.links = new GithubRepository(deps.db);
    this.#detector = new DeploymentDetector(deps.hosts);
    this.#classifier = new DeploymentClassifier(deps.addresses);
    this.#sync = new GithubSyncService(this.#detector, deps.configs);
    this.#deliveries = new GithubDeliveryService({
      classifier: this.#classifier,
      jobs: deps.jobs,
      issueEvents: deps.issueEvents,
      rereads: deps.rereads,
      github: this.links,
      disabled: deps.disabled,
      deliveries: new DeliveryRepository(deps.db),
      deployments: this.#detector,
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
   * Read an installation's repositories with a client and find where each is deployed.
   *
   * @param api - the installation's client
   * @returns every repository listed and what reading each found
   */
  public async analyseInstallation(
    api: GitHubClient,
  ): Promise<InstallationReading> {
    return this.#sync.analyseInstallation(api);
  }

  /**
   * Work out what a `deployment_status` delivery is a deployment of.
   *
   * @param delivery - the delivery
   * @returns the deployment, or null when it is not one to check
   */
  public classifyDeployment(
    delivery: Parameters<DeploymentClassifier['classify']>[0],
  ): ReturnType<DeploymentClassifier['classify']> {
    return this.#classifier.classify(delivery);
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
