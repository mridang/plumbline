/**
 * @packageDocumentation
 *
 * The list, send, prune and mark orchestration for Web Push, over a sender and a subscription store. It owns the rule that a 404 or 410 means the subscription is gone (drop it) and a 2xx means delivered (stamp it).
 */

import { Aes128GcmEncryptor } from '../encryptor/aes128gcm';
import { FetchPushTransport } from '../transport/fetch';
import { WebPushSender } from '../sender/web';
import { Es256VapidSigner } from '../signer/es256';
import type { PushPayload } from '../message/payload';
import type { PushSubscriptionRecord } from '../subscription/record';
import type { PushSubscriptionStore } from '../subscription/store';
import type { VapidConfig } from '../signer/signer';
import type {
  BroadcastResult,
  DeliveryOutcome,
  PushService,
  VapidWebPushOptions,
  WebPushOptions,
} from './service';

/**
 * Sends to subscriptions and keeps the store honest about which still exist.
 *
 * @public
 */
export class WebPush implements PushService {
  /**
   * Make a service.
   *
   * @param options - the sender, store and clock it works with
   */
  public constructor(private readonly options: WebPushOptions) {}

  /**
   * A {@link WebPush} for a VAPID identity with the standard pieces: `aes128gcm`
   * encryption and ES256 signing. Hand in a `transport` to send through
   * something other than the platform's `fetch`.
   *
   * @param vapid - the application server's identity
   * @param store - the registered subscriptions
   * @param options - the clock and, optionally, the transport
   * @returns a service with the standard pieces
   */
  public static forVapid(
    vapid: VapidConfig,
    store: PushSubscriptionStore,
    options: VapidWebPushOptions,
  ): WebPush {
    return new WebPush({
      sender: new WebPushSender({
        signer: new Es256VapidSigner(vapid, options.clock),
        encryptor: new Aes128GcmEncryptor(),
        transport: options.transport ?? new FetchPushTransport(),
        ttlSeconds: options.ttlSeconds,
      }),
      store,
      clock: options.clock,
    });
  }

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
   * Send `payload` to every stored subscription.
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
