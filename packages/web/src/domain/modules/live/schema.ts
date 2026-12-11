/**
 * @packageDocumentation
 *
 * The tables of this area. The live dashboard: which repositories each person may see, and the log of facts it replays.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

/**
 * A repository a person can see, as GitHub said when they last signed in: one
 * row each, with that time. Access older than twelve hours is not honoured.
 */
export const userRepositories = sqliteTable(
  'user_repositories',
  {
    user_id: integer('user_id').notNull(),
    repo: text('repo').notNull(),
    granted_at: text('granted_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.user_id, table.repo] }),
    index('idx_user_repositories_repo').on(table.repo, table.user_id),
  ],
);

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
