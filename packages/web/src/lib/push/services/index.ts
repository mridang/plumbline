/**
 * @packageDocumentation
 *
 * The service is what the app calls. {@link WebPush} sends to one subscription
 * with {@link WebPush.deliver} or to every stored one with {@link WebPush.broadcast}.
 * It passes each send to a sender, then keeps the store in step with the answer:
 * a 2xx stamps the subscription as sent, and a 404 or 410 removes it.
 *
 * ```ts
 * import { WebPush } from '@/lib/push';
 * import { systemClock } from '@/utils/clock';
 *
 * const push = new WebPush({ sender, store, clock: systemClock });
 * const outcome = await push.deliver(subscription, { title: 'Hello', body: 'World' });
 * const totals = await push.broadcast({ title: 'Build finished', body: 'All checks passed' });
 * // outcome.delivered and outcome.pruned; totals.sent and totals.pruned
 * ```
 *
 * `sender` is a {@link PushSender} and `store` a {@link PushSubscriptionStore}.
 */

export { WebPush } from './web';
