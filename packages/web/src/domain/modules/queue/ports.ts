/**
 * @packageDocumentation
 *
 * What the queue module needs from outside it: the scanner that names the jobs
 * and runs them. The composition root satisfies the port with an object built
 * from the scans module's service.
 */

import type { ScanJob, ScannerNamespace } from './model';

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
