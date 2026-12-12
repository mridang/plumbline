/**
 * @packageDocumentation
 *
 * The shapes the push module passes around: a subscription as a person's
 * browser registered it, who owns a stored one, and what checking a
 * request body came to.
 */

import type { PushSubscriptionRecord } from '@/lib/push';

/**
 * A stored subscription together with the person it belongs to. Only that
 * person can list, test or remove it.
 */
export interface OwnedSubscription extends PushSubscriptionRecord {
  readonly user_id: number;
}

/**
 * A subscription that passed the checks: a public https endpoint and both
 * keys, so it is safe to store and to send to.
 */
export interface CheckedSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/**
 * What checking a subscription came to: the subscription, or one sentence
 * for each thing that is wrong with it.
 */
export type SubscriptionCheck =
  | { readonly ok: true; readonly value: CheckedSubscription }
  | { readonly ok: false; readonly errors: readonly string[] };
