/**
 * @packageDocumentation
 *
 * What sending a notification to stored subscriptions comes to, and the options the standard service is built from.
 */

import type { Clock } from '@/utils/clock';
import type { PushSender } from '../senders/sender';
import type { PushSubscriptionStore } from '../subscriptions/store';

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
 * What a `WebPush` is made of.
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
