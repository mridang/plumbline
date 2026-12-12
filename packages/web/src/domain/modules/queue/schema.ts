/**
 * @packageDocumentation
 *
 * The table of the scan queue: the scans that wait for a consumer.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * A scan waiting for the scan queue (see `repository.ts`): the newest job of
 * each key, kept until a consumer has finished it.
 */
export const pendingScans = sqliteTable(
  'pending_scans',
  {
    key: text('key').primaryKey(),
    job: text('job').notNull(),
    seq: integer('seq').notNull(),
    enqueued_at: text('enqueued_at').notNull(),
    claimed_at: text('claimed_at'),
  },
  (table) => [index('idx_pending_scans_enqueued').on(table.enqueued_at)],
);
