/**
 * @packageDocumentation
 *
 * What the cron trigger needs from outside it: the sites that are due, the
 * GitHub installations to keep current, the scan queue it leaves work with and
 * the plan's limits. The composition root satisfies each port with an object
 * built from another module's service.
 */

import type { RecheckJob, ScanQueue, TriggerEnv } from './model';

/** A site found through GitHub, with the person it belongs to. */
export interface DueSite {
  /** The person the site belongs to. */
  readonly user_id: number;
  /** The site's host name. */
  readonly host: string;
  /** The repository it was found through, when it was found through one. */
  readonly repo: string | null;
}

/** Finds the sites that are due for a check. */
export interface DueSites {
  /**
   * The sites last checked before `cutoff` or never, the longest-waiting first.
   *
   * @param cutoff - sites last checked before this time are due
   * @param limit - the most sites to return
   * @returns the due sites
   */
  of(cutoff: string, limit: number): Promise<DueSite[]>;
}

/** The installation of the GitHub App that was read longest ago. */
export interface StaleInstallation {
  /** The person who owns the installation. */
  readonly user_id: number;
  /** The installation's id. */
  readonly installation_id: number;
}

/** The GitHub installations the cron trigger keeps current. */
export interface SiteSync {
  /**
   * Whether GitHub is set up, so installations can be read at all.
   *
   * @returns whether it is
   */
  isConfigured(): boolean;
  /**
   * The installation read longest ago, if that was before `before`.
   *
   * @param before - installations read before this time are stale
   * @returns the installation, or undefined when none is stale
   */
  staleInstallation(before: string): Promise<StaleInstallation | undefined>;
  /**
   * Count a failed read as an attempt, so the installation is not the oldest again.
   *
   * @param installationId - the installation
   * @param at - when the attempt was made
   */
  touchInstallation(installationId: number, at: string): Promise<void>;
  /**
   * Read an installation and add the sites it shows.
   *
   * @param userId - the person who owns it
   * @param installationId - the installation
   */
  syncAsApp(userId: number, installationId: number): Promise<void>;
}

/** The scan queue the trigger leaves re-checks with. */
export interface ScanJobs {
  /**
   * Leave `job` for the scanners.
   *
   * @param queue - the queue binding, or undefined where the Worker has none
   * @param job - the work
   * @param now - the time
   * @returns whether a message was sent
   */
  enqueueScan(
    queue: ScanQueue | undefined,
    job: Readonly<RecheckJob>,
    now?: Date,
  ): Promise<boolean>;
  /**
   * Send the jobs that have waited too long again.
   *
   * @param queue - the queue binding
   * @returns how many jobs were sent again
   */
  sweepPending(queue: ScanQueue): Promise<number>;
}

/** What the plan in force allows the trigger. */
export interface Plan {
  /**
   * The limits for the plan named in the Worker's settings.
   *
   * @param env - the Worker's settings
   * @returns how many sites one trigger re-checks
   */
  readLimits(env: Readonly<TriggerEnv>): { readonly scheduledBatch: number };
}
