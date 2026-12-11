/**
 * @packageDocumentation
 *
 * The tables of this area. The saved results of the checks of a site.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The outcome of one scan of a domain: the address that was scanned, how many
 * checks passed, warned, failed and were skipped, and every check's outcome as
 * a JSON array.
 */
export const reports = sqliteTable(
  'reports',
  {
    id: text('id').primaryKey(),
    domain_id: text('domain_id').notNull(),
    user_id: integer('user_id').notNull(),
    url: text('url').notNull(),
    passed: integer('passed').notNull(),
    warned: integer('warned').notNull(),
    failed: integer('failed').notNull(),
    skipped: integer('skipped').notNull(),
    outcomes: text('outcomes').notNull(),
    created_at: text('created_at').notNull(),
    /** The commit the repository was last known to be at, when the report was made; null when unknown. */
    sha: text('sha'),
  },
  (table) => [
    index('idx_reports_domain_page').on(
      table.domain_id,
      sql`${table.created_at} DESC`,
      sql`${table.id} DESC`,
    ),
  ],
);
