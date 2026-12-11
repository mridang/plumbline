/**
 * @packageDocumentation
 *
 * The tables of this area. The browsers a person turned notifications on in.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** A browser or device a person turned notifications on for. */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    endpoint: text('endpoint').primaryKey(),
    user_id: integer('user_id').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    created_at: text('created_at').notNull(),
    last_sent_at: text('last_sent_at'),
  },
  (table) => [index('idx_push_subscriptions_user').on(table.user_id)],
);
