/**
 * @packageDocumentation
 *
 * The table of this area: the reports behind the checks on pull requests.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * What a check on a pull request found, kept under a random id so the check's
 * link opens it, and an agent can read it as JSON, without signing in.
 */
export const previewReports = sqliteTable(
  'preview_reports',
  {
    id: text('id').primaryKey(),
    repo: text('repo').notNull(),
    sha: text('sha').notNull(),
    url: text('url').notNull(),
    errors: integer('errors').notNull(),
    warnings: integer('warnings').notNull(),
    hints: integer('hints').notNull(),
    findings: text('findings').notNull(),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_preview_reports_created').on(table.created_at),
    index('idx_preview_reports_commit').on(table.repo, table.sha, table.url),
  ],
);
