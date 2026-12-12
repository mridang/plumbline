/**
 * @packageDocumentation
 *
 * The tables of this module: which repositories are switched off, and which
 * environments reported no address.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

/**
 * A repository whose checks are turned off: one row each, with who turned them
 * off and when. Its webhooks and scheduled checks are skipped.
 */
export const disabledRepos = sqliteTable('disabled_repos', {
  repo: text('repo').primaryKey(),
  user_id: integer('user_id').notNull(),
  disabled_at: text('disabled_at').notNull(),
});

/**
 * Repositories whose own `plumbline.yaml` says `enabled: false`, and when that
 * was seen. Treated like `disabled_repos`; the file is its source of truth.
 */
export const configDisabledRepos = sqliteTable('config_disabled_repos', {
  repo: text('repo').primaryKey(),
  disabled_at: text('disabled_at').notNull(),
});

/**
 * Environments whose latest successful deployment reported no usable address,
 * so the repository page can say how to fix it.
 */
export const deployUrlGaps = sqliteTable(
  'deploy_url_gaps',
  {
    repo: text('repo').notNull(),
    environment: text('environment').notNull(),
    seen_at: text('seen_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.repo, table.environment] })],
);
