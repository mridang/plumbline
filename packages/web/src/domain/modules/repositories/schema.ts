/**
 * @packageDocumentation
 *
 * The tables of this module. Which repositories are switched off, which
 * environments reported no address, and which repositories each person may see.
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
