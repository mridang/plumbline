/**
 * @packageDocumentation
 *
 * The tables of this area. The saved results of the checks of a site: the reports a person's browser made, the runs the server made, and the reports of pull-request previews.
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

/**
 * One server-side run of the checks on a host, started by a deployment.
 * `findings` is a JSON array of `{ id, severity, message }`.
 */
export const suiteRuns = sqliteTable(
  'suite_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    host: text('host').notNull(),
    repo: text('repo'),
    sha: text('sha'),
    status: integer('status').notNull(),
    /** SHA-256 of the response the run read; null for a run from before it was kept. */
    hash: text('hash'),
    /** Fingerprint of the rules the run applied; null for a run from before it was kept. */
    rules: text('rules'),
    ran_at: text('ran_at').notNull(),
    findings: text('findings').notNull(),
    /** The page's validators, so the next run can ask whether it changed. */
    etag: text('etag'),
    last_modified: text('last_modified'),
    /** How the run started: `deployment`, `scheduled` or `config` (a change to plumbline.yaml). */
    kind: text('kind').notNull().default('deployment'),
    /** How many checks ended each way; null for a run from before they were kept. */
    passed: integer('passed'),
    warned: integer('warned'),
    failed: integer('failed'),
    skipped: integer('skipped'),
    /** Every check's outcome as JSON, to open the run as a report; null when not kept. */
    outcomes: text('outcomes'),
  },
  (table) => [
    index('idx_suite_runs_host').on(table.user_id, table.host, table.id),
    index('idx_suite_runs_history').on(
      table.user_id,
      table.host,
      sql`${table.ran_at} DESC`,
      sql`${table.id} DESC`,
    ),
  ],
);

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
