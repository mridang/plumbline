/**
 * @packageDocumentation
 *
 * What the queue module needs from outside it. The composition root satisfies
 * each port with an object built from another module's service.
 */

import type { ScanJob, ScannerNamespace } from './model';

/** A site found through GitHub, with the person it belongs to. */
export interface DueSite {
  readonly user_id: number;
  readonly host: string;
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
  readonly user_id: number;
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

/** Names the scan jobs and runs them in a scanner Durable Object. */
export interface JobScanner {
  /**
   * The key a job is kept under: a newer job for the same key replaces an older one.
   *
   * @param job - the job
   * @returns the key
   */
  keyOf(job: Readonly<ScanJob>): string;
  /**
   * Run `job` in the scanner Durable Object called `name`; throws when it fails.
   *
   * @param namespace - the scanner's namespace, or undefined where the Worker has none
   * @param name - the object's name
   * @param job - the job
   */
  runJobThrough(
    namespace: ScannerNamespace | undefined,
    name: string,
    job: Readonly<ScanJob>,
  ): Promise<void>;
}
