/**
 * @packageDocumentation
 *
 * What sending a notification looks like to the code that wants one sent: the interface, what a delivery and a broadcast come to, and the options of the standard service.
 */

import { WebPush } from './web';
import type { PushTransport } from '../transport/transport';
import type { PushSender } from '../sender/sender';
import type { PushPayload } from '../message/payload';
import type { PushSubscriptionRecord } from '../subscription/record';
import type { PushSubscriptionStore } from '../subscription/store';
import type { Clock } from '@/utils/clock';

/**
 * What delivering to one subscription came to.
 *
 * @public
 */
export interface DeliveryOutcome {
  /** True when the push service accepted it (2xx). */
  readonly delivered: boolean;
  /** True when the subscription was gone (404/410) and was removed. */
  readonly pruned: boolean;
}

/**
 * What a broadcast came to.
 *
 * @public
 */
export interface BroadcastResult {
  /** How many subscriptions accepted the push. */
  readonly sent: number;
  /** How many gone subscriptions were dropped. */
  readonly pruned: number;
}

/**
 * What sending a notification looks like to the code that wants one sent.
 *
 * @public
 */
export interface PushService {
  /**
   * Send to one subscription: drop it on Gone, stamp it on success.
   *
   * @param subscription - the browser to send to
   * @param payload - what to send
   * @returns whether it was delivered or the subscription was dropped
   */
  deliver(
    subscription: PushSubscriptionRecord,
    payload: PushPayload,
  ): Promise<DeliveryOutcome>;
  /**
   * Send `payload` to every stored subscription.
   *
   * @param payload - what to send
   * @returns how many were sent and how many dropped
   */
  broadcast(payload: PushPayload): Promise<BroadcastResult>;
}

/**
 * What a {@link WebPush} is made of.
 *
 * @public
 */
export interface WebPushOptions {
  /** Sends one message. */
  readonly sender: PushSender;
  /** The registered subscriptions. */
  readonly store: PushSubscriptionStore;
  /** Where the time of a delivery comes from. */
  readonly clock: Clock;
}

/**
 * What {@link WebPush.forVapid} needs beyond the identity and the store.
 *
 * @public
 */
export interface VapidWebPushOptions {
  /** Where the time comes from. */
  readonly clock: Clock;
  /** How a request is sent; the platform's `fetch` by default. */
  readonly transport?: PushTransport;
  /** How long the push service may queue a message for an offline device. */
  readonly ttlSeconds?: number;
}
