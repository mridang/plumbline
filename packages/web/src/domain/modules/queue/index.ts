/**
 * @packageDocumentation
 *
 * How the scans of a deployment, of a change of rules and of the scheduled
 * re-check reach the scanner containers. A producer leaves a job in
 * `pending_scans` (this module's table) and sends a small message naming its
 * key; the Worker's queue consumer claims the job under a lease, runs it in a
 * scanner Durable Object of its own, and retries a failed job with a growing
 * delay before dead-lettering it. A newer job for the same key replaces an
 * older one that has not started, and a job whose message was lost is sent
 * again by the sweep.
 *
 * The module imports no other module: naming a job and running it in a
 * scanner come in through the `JobScanner` port. Other code imports it only
 * through this barrel and gets the instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { queue } = services();
 * await queue.enqueueScan(sender, {
 *   kind: 'recheck',
 *   userId: 7,
 *   host: 'example.com',
 *   repo: 'acme/site',
 * });
 * ```
 */

export { QueueService } from './service';
export {
  ScanFailedError,
  SCAN_DEAD_LETTER_NAME,
  SCAN_QUEUE_NAME,
} from './model';
export type {
  Deployment,
  ScanJob,
  ScanMessage,
  ScanQueue,
  ScannerNamespace,
  SuiteJob,
} from './model';
export type { JobScanner } from './ports';
