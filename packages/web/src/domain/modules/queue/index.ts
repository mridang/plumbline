/**
 * @packageDocumentation
 *
 * The queue module: how the scans of a deployment, of a change of rules and of
 * the scheduled re-check reach the scanner containers. It owns `pending_scans`,
 * the scan queue's consumer, the cron trigger that leaves a re-check of each
 * due site, and the limits of a Cloudflare plan. It imports no other module:
 * the sites that are due, the GitHub installations and the scanner that runs a
 * job come in through ports.
 *
 * @example
 * ```ts
 * const queue = new QueueService({ db, dueSites, installations, scanner, sender });
 * await queue.scans.enqueueScan(sender, { kind: 'recheck', userId, host, repo });
 * await queue.trigger.scheduled(env);
 * ```
 */

export { QueueService } from './service';
export type { QueueDependencies } from './service';
export { FREE_LIMITS, PAID_LIMITS, PlanLimits } from './limits';
export type { Limits } from './limits';
export { ScanFailedError } from './errors';
export { SCAN_DEAD_LETTER_NAME, SCAN_QUEUE_NAME } from './scan-queue';
export type {
  Deployment,
  ScanJob,
  ScanMessage,
  ScanQueue,
  ScannerNamespace,
  SuiteJob,
} from './model';
export type {
  DueSite,
  DueSites,
  JobScanner,
  SiteSync,
  StaleInstallation,
} from './ports';
