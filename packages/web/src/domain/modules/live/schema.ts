/**
 * @packageDocumentation
 *
 * The tables of this area. The live dashboard: the log of facts it replays.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** What happened to a person's sites, in order, for the live dashboard to replay. */
export const liveEvents = sqliteTable(
  'live_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    payload: text('payload').notNull(),
    created_at: text('created_at').notNull(),
  },
  (table) => [index('idx_live_events_user').on(table.user_id, table.id)],
);
