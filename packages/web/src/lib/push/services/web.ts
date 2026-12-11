/**
 * @packageDocumentation
 *
 * The list, send, prune and mark orchestration for Web Push, over a sender and a subscription store. It owns the rule that a 404 or 410 means the subscription is gone (drop it) and a 2xx means delivered (stamp it).
 */

import type { PushPayload } from '../messages/payload';
import type { PushSubscriptionRecord } from '../subscriptions/record';
import type {
  BroadcastResult,
  DeliveryOutcome,
  WebPushOptions,
} from './service';

/**
 * Sends to subscriptions and keeps the store honest about which still exist.
 *
 * @public
 */
export class WebPush {
  /**
   * Make a service.
   *
   * @param options - the sender, store and clock it works with
   */
  public constructor(private readonly options: WebPushOptions) {}

  /**
   * Send to one subscription: drop it on Gone, stamp it on success.
   *
   * @param subscription - the browser to send to
   * @param payload - what to send
   * @returns whether it was delivered or the subscription was dropped
   */
  public async deliver(
    subscription: PushSubscriptionRecord,
    payload: PushPayload,
  ): Promise<DeliveryOutcome> {
    const result = await this.options.sender.send(subscription, payload);
    if (result.gone) {
      await this.options.store.remove(subscription.endpoint);
      return { delivered: false, pruned: true };
    }
    const delivered = result.status >= 200 && result.status < 300;
    if (delivered) {
      await this.options.store.markSent(
        subscription.endpoint,
        this.options.clock.nowIso(),
      );
    }
    return { delivered, pruned: false };
  }

  /**
   * Send `payload` to every stored subscription, one after another.
   *
   * @param payload - what to send
   * @returns how many were sent and how many dropped
   */
  public async broadcast(payload: PushPayload): Promise<BroadcastResult> {
    const subscriptions = await this.options.store.listAll();
    return subscriptions.reduce<Promise<BroadcastResult>>(
      async (accumulated, subscription) => {
        const acc = await accumulated;
        const { delivered, pruned } = await this.deliver(subscription, payload);
        return {
          sent: acc.sent + (delivered ? 1 : 0),
          pruned: acc.pruned + (pruned ? 1 : 0),
        };
      },
      Promise.resolve({ sent: 0, pruned: 0 }),
    );
  }
}
