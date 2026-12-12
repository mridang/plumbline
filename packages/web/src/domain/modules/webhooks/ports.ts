/**
 * @packageDocumentation
 *
 * What the webhooks module needs from outside it: the deployment classifier
 * and the reader of pushes, the record of installations, the app's client, the
 * scan queue, the issue events and the switches of a repository. The
 * composition root satisfies each port with an object built from another
 * module's service, so this module imports no other module.
 */

import type { GitHubClient } from '@/lib/github';
import type { Delivery } from './model';

/** Whether a repository's checks are turned off, which its deliveries must respect. */
export interface RepoSwitches {
  /**
   * Whether checks are off for the repository, by the switch or by its file.
   *
   * @param repo - the repository's full name
   * @returns true when they are off
   */
  isRepoDisabled(repo: string): Promise<boolean>;
  /**
   * Whether a person turned the repository's checks off with the switch.
   *
   * @param repo - the repository's full name
   * @returns true when the switch is off
   */
  isRepoSwitchedOff(repo: string): Promise<boolean>;
}

/** A successful deployment worth checking. */
export interface Deployment {
  /** The live site, or a preview of a branch or pull request. */
  readonly environment: 'production' | 'preview';
  /** The name of the deployment environment as GitHub has it. */
  readonly name: string;
  /** The repository's full name. */
  readonly repo: string;
  /** The commit that was deployed. */
  readonly sha: string | null;
  /** The address the deployment says it can be reached at, when it says. */
  readonly url: string | null;
}

/** What a deployment leaves for the scan queue. */
export interface DeploymentJob {
  readonly installationId: number;
  readonly userId: number;
  readonly deployed: Deployment;
  /** The app's public origin, for the link in a check to its report. */
  readonly appUrl?: string;
  /** Check even a commit that was checked before (the rules changed). */
  readonly force?: boolean;
}

/** Leaves the jobs deliveries start. */
export interface DeploymentJobs {
  /**
   * Leave a job with the scan queue.
   *
   * @param job - what to check
   * @returns whether a message was sent
   */
  enqueue(job: DeploymentJob): Promise<boolean>;
}

/** The parts of an `issues` delivery the issue events read. */
export interface IssueDeliveryFields {
  readonly action?: string;
  readonly repository?: { readonly full_name?: string };
  readonly issue?: { readonly number?: number };
  readonly sender?: { readonly login?: string };
}

/** What people do to the issues the app opened. */
export interface IssueEvents {
  /**
   * Follow what a person did to an issue of the app.
   *
   * @param slug - the app's slug
   * @param delivery - the delivery
   * @param makeApi - makes the GitHub client
   */
  handleIssueEvent(
    slug: string,
    delivery: Readonly<IssueDeliveryFields>,
    makeApi: () => Promise<GitHubClient>,
  ): Promise<void>;
}

/** Reads an installation again when it changed. */
export interface InstallationReads {
  /**
   * Read one installation as the app and store what was found.
   *
   * @param userId - the person who owns it
   * @param installationId - the installation
   */
  reread(userId: number, installationId: number): Promise<void>;
}

/** Tells what a delivery of a deployment status is a deployment of. */
export interface DeploymentClassification {
  /**
   * What the delivery is: null unless it reports a success.
   *
   * @param delivery - the delivery
   * @returns the deployment, or null
   */
  classify(delivery: Readonly<Delivery>): Deployment | null;
}

/** Reads what a push touched. */
export interface PushReader {
  /**
   * Whether a push touched a Wrangler configuration.
   *
   * @param delivery - the push
   * @returns whether it did
   */
  touchesWrangler(delivery: Readonly<Delivery>): boolean;
  /**
   * Whether a push changed the repository's `plumbline` configuration.
   *
   * @param delivery - the push
   * @returns whether it did
   */
  touchesConfig(delivery: Readonly<Delivery>): boolean;
  /**
   * Whether a push went to the repository's default branch.
   *
   * @param delivery - the push
   * @returns whether it did
   */
  isDefaultBranchPush(delivery: Readonly<Delivery>): boolean;
}

/** The installations the app knows of. */
export interface InstallationLedger {
  /**
   * Forget an installation and what was read from it.
   *
   * @param installationId - the installation
   */
  removeInstallation(installationId: number): Promise<void>;
  /**
   * The person who owns an installation.
   *
   * @param installationId - the installation
   * @returns the person's id, or undefined
   */
  ownerOfInstallation(installationId: number): Promise<number | undefined>;
}

/** The GitHub App as the deliveries see it. */
export interface AppAccess {
  /** The app's settings, or null when GitHub is not set up here. */
  readonly config: {
    readonly slug: string;
    readonly webhookSecret: string;
  } | null;
  /**
   * A client that acts as the app on one installation.
   *
   * @param installationId - the installation
   * @returns the client
   */
  installationClient(installationId: number): Promise<GitHubClient>;
}
