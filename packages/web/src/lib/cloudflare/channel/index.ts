/**
 * @packageDocumentation
 *
 * A channel over Durable Objects, behind the core `Channel` interface.
 *
 * ## Example
 *
 * ```ts
 * import { DurableObjectChannel } from '@/lib/cloudflare/channel';
 *
 * const channel = new DurableObjectChannel<string, { notify(user: string): Promise<void> }>(
 *   env.USER_HUB,
 *   (userId) => userId,
 *   (hub, userId) => hub.notify(userId),
 * );
 * await channel.publish('user-7');
 * ```
 */

export { DurableObjectChannel } from './channel';
export type { NamespaceBinding } from './channel';
