/**
 * @packageDocumentation
 *
 * The storage the push library needs but does not own: the set of registered subscriptions. The app implements it over D1 or an in-memory list; the library stays free of any database.
 */

import type { PushSubscriptionRecord } from './record';

/**
 * Storage the push library needs but does not own: the set of registered
 * subscriptions. The app implements this port (over D1, an in-memory list,
 * etc.); the library stays free of any database.
 *
 * @public
 */
export interface PushSubscriptionStore {
  /**
   * Read every active subscription.
   *
   * @returns every active subscription
   */
  listAll(): Promise<readonly PushSubscriptionRecord[]>;
  /**
   * Insert or replace a subscription keyed by `endpoint`.
   *
   * @param record - the subscription to keep
   * @param nowIso - the current time as an ISO timestamp
   * @returns a promise that resolves once the subscription is kept
   */
  upsert(record: PushSubscriptionRecord, nowIso: string): Promise<void>;
  /**
   * Drop the subscription keyed by `endpoint`. Idempotent.
   *
   * @param endpoint - the subscription's push service address
   * @returns a promise that resolves once the subscription is gone
   */
  remove(endpoint: string): Promise<void>;
  /**
   * Stamp the most-recent send time for a subscription.
   *
   * @param endpoint - the subscription's push service address
   * @param nowIso - the current time as an ISO timestamp
   * @returns a promise that resolves once the time is stamped
   */
  markSent(endpoint: string, nowIso: string): Promise<void>;
}
