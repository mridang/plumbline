/**
 * @packageDocumentation
 *
 * The webhook deliveries already handled. GitHub sends a delivery again when
 * it is not sure it arrived, so the id of each delivery is kept for a week and
 * a repeat is recognised and ignored.
 */

import { lt } from 'drizzle-orm';

import { webhookDeliveries } from './schema';
import type { Database } from '@/lib/cloudflare';

/** How long a delivery id is remembered, in milliseconds. */
const DELIVERY_MEMORY_MS = 7 * 24 * 60 * 60 * 1000;

/** Remembers the deliveries that were handled. */
export class DeliveryRepository {
  readonly #db: Database;

  /**
   * Make the repository.
   *
   * @param db - the database the delivery ids are kept in
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Remember a delivery id. False when it was already remembered, which means
   * GitHub sent the delivery again. Ids older than a week are forgotten.
   *
   * @param deliveryId - GitHub's id of the delivery
   * @param now - the time of the delivery
   * @returns whether the delivery is new
   */
  public async claimDelivery(
    deliveryId: string,
    now = new Date(),
  ): Promise<boolean> {
    await this.#db
      .delete(webhookDeliveries)
      .where(
        lt(
          webhookDeliveries.received_at,
          new Date(now.getTime() - DELIVERY_MEMORY_MS).toISOString(),
        ),
      );
    const claimed = await this.#db
      .insert(webhookDeliveries)
      .values({ delivery_id: deliveryId, received_at: now.toISOString() })
      .onConflictDoNothing()
      .returning({ id: webhookDeliveries.delivery_id });
    return claimed.length > 0;
  }
}
