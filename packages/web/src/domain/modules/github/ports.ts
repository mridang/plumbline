/**
 * @packageDocumentation
 *
 * What the GitHub module needs from outside it. The composition root satisfies
 * each port with an object built from another module's service.
 */

import type { GitHubClient } from '@/lib/github';
import type { Deployment } from './deployment';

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

/** Reads the host out of an address or a route pattern. */
export interface HostReader {
  /**
   * The public host a text names, or why it names none.
   *
   * @param raw - the text
   * @returns the host
   */
  parseHost(
    raw: string,
  ): { readonly ok: true; readonly value: string } | { readonly ok: false };
}

/** Reads a repository's configuration file. */
export interface ConfigReader {
  /**
   * The sites the repository's file at `ref` declares.
   *
   * @param api - the GitHub client
   * @param repo - the repository's full name
   * @param ref - the branch or commit
   * @returns the file's sites, or null when the file could not be read
   */
  loadConfig(
    api: GitHubClient,
    repo: string,
    ref: string,
  ): Promise<{
    readonly loaded: { readonly sites: readonly string[] } | null;
    readonly unreadable: string | null;
  }>;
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
export interface IssueDeliveryShape {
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
    delivery: Readonly<IssueDeliveryShape>,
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
  reread(userId: number, installationId: number): Promise<unknown>;
}
