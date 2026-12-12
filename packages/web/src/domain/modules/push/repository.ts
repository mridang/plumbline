/**
 * @packageDocumentation
 *
 * D1-backed store of Web Push subscriptions. A subscription belongs to a
 * person (`user_id`): they opt in on each device by subscribing, and only they
 * can list or remove it. Subscriptions are inserted on subscribe, deleted on
 * 404/410 or when the person turns notifications off, and found by person when
 * one of their sites changes.
 */

import { eq } from 'drizzle-orm';

import { pushSubscriptions } from './schema';
import type { OwnedSubscription } from './model';
import type { Database } from '@/lib/cloudflare';
import type { PushSubscriptionRecord, PushSubscriptionStore } from '@/lib/push';

/**
 * The stored subscriptions: every operation over `push_subscriptions`. It
 * implements the store the push sender in `@/lib/push` reads and prunes, so
 * the sender and the service share one table.
 */
export class PushSubscriptionRepository implements PushSubscriptionStore {
  readonly #db: Database;

  /**
   * Make the repository.
   *
   * @param db - the database the subscriptions are stored in
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Upsert a subscription keyed by `endpoint`. Browsers may reissue the same
   * `endpoint` with rotated keys, and a device may change hands (someone else
   * signs in on it), so the row is replaced on conflict.
   *
   * @param record - the subscription and its owner
   * @param nowIso - when it was registered, as an ISO timestamp
   */
  public async upsert(
    record: OwnedSubscription,
    nowIso: string,
  ): Promise<void> {
    const mutable = {
      user_id: record.user_id,
      p256dh: record.p256dh,
      auth: record.auth,
    };
    await this.#db
      .insert(pushSubscriptions)
      .values({ endpoint: record.endpoint, ...mutable, created_at: nowIso })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: mutable });
  }

  /**
   * Read every active subscription.
   *
   * @returns each subscription's endpoint and keys
   */
  public async listAll(): Promise<readonly PushSubscriptionRecord[]> {
    return this.#db
      .select({
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
      })
      .from(pushSubscriptions);
  }

  /**
   * Read the subscriptions of one person, by an index lookup and not a table read.
   *
   * @param userId - the person's id
   * @returns their subscriptions
   */
  public async listForUser(
    userId: number,
  ): Promise<readonly OwnedSubscription[]> {
    return this.#db
      .select({
        endpoint: pushSubscriptions.endpoint,
        user_id: pushSubscriptions.user_id,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, userId));
  }

  /**
   * Drop the row keyed by `endpoint`. Removing one that is gone is not an error.
   *
   * @param endpoint - the subscription's endpoint
   */
  public async remove(endpoint: string): Promise<void> {
    await this.#db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint));
  }

  /**
   * Stamp the time of the most recent send to a subscription.
   *
   * @param endpoint - the subscription's endpoint
   * @param nowIso - the time, as an ISO timestamp
   */
  public async markSent(endpoint: string, nowIso: string): Promise<void> {
    await this.#db
      .update(pushSubscriptions)
      .set({ last_sent_at: nowIso })
      .where(eq(pushSubscriptions.endpoint, endpoint));
  }
}
