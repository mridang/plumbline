/**
 * @packageDocumentation
 *
 * The tables of this area. The sites a person keeps an eye on.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/**
 * A site a person keeps an eye on, unique per (person, host). `checks` is a
 * JSON array of the check ids chosen for it, or null for every check.
 */
export const domains = sqliteTable(
  'domains',
  {
    id: text('id').primaryKey(),
    user_id: integer('user_id').notNull(),
    host: text('host').notNull(),
    checks: text('checks'),
    /** `owner/name` of the repository the domain was found in; null when added by hand. */
    repo: text('repo'),

    /**
     * Where the site came from: `manual` (a person added it), `config` (the
     * sites list of plumbline.yaml), `deployment` (a deployment's address) or
     * `fallback` (a Wrangler route or the Website field). Only a source other
     * than `manual` can drop the site again.
     */
    source: text('source').notNull().default('manual'),
    /** The environment that reported a `deployment` site; null for the others. */
    environment: text('environment'),
    /** When the domain was last checked on the server; the empty string when never. */
    checked_at: text('checked_at').notNull().default(''),
    /** When the check that is running now began; null when none is. */
    checking_since: text('checking_since'),
    /** What the last check found; null before the first. */
    errors: integer('errors'),
    warnings: integer('warnings'),
    hints: integer('hints'),
    /** Whether the last check could reach the site (1) or not (0). */
    reachable: integer('reachable').notNull().default(1),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('sqlite_autoindex_domains_2').on(table.user_id, table.host),
    index('idx_domains_user_created').on(
      table.user_id,
      table.created_at,
      table.id,
    ),
    index('idx_domains_due')
      .on(table.checked_at)
      .where(sql`${table.repo} IS NOT NULL`),
    index('idx_domains_repo')
      .on(table.repo)
      .where(sql`${table.repo} IS NOT NULL`),
  ],
);
