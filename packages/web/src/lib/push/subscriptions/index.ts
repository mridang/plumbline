/**
 * @packageDocumentation
 *
 * A stored push subscription and the things done with it. A subscription is the
 * three fields the browser gives the page (see {@link PushSubscriptionRecord}).
 * The app keeps the list of them in its own database by implementing
 * {@link PushSubscriptionStore}, and {@link SubscriptionIds} gives each one a
 * stable id that is safe to put in a URL path. The id is the SHA-256 of the
 * endpoint, so the endpoint itself never appears in the path.
 *
 * ```ts
 * import { SubscriptionIds } from '@/lib/push';
 *
 * const ids = new SubscriptionIds();
 * const id = await ids.idFor(subscription.endpoint);
 * // /api/subscriptions/{id}
 * ids.isValid(id); // true
 * ```
 */

export { SubscriptionIds } from './ids';
export type { PushSubscriptionRecord } from './record';
export type { PushSubscriptionStore } from './store';
