/**
 * @packageDocumentation
 *
 * A Cloudflare Queue producer behind the core `Queue` interface.
 *
 * ## Example
 *
 * ```ts
 * import { CloudflareQueue } from '@/lib/cloudflare/queue';
 *
 * const scans = new CloudflareQueue<{ key: string }>(env.SCAN_QUEUE);
 * await scans.send({ key: 'job-1' });
 * ```
 */

export { CloudflareQueue } from './queue';
export type { QueueBinding } from './queue';
