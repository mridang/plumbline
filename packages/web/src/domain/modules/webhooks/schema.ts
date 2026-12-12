/**
 * @packageDocumentation
 *
 * The table of the webhooks module: the ids of the deliveries already handled.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The id GitHub gave a webhook delivery, kept so a retried delivery is not handled twice. */
export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    delivery_id: text('delivery_id').primaryKey(),
    received_at: text('received_at').notNull(),
  },
  (table) => [index('idx_webhook_deliveries_received').on(table.received_at)],
);
