/**
 * @packageDocumentation
 *
 * The tables of this area. The server-side runs of the checks: runs, their issues, previews, webhook deliveries and the queue of scans.
 *
 * The hand-written SQL migrations in `/migrations` remain authoritative; this
 * file mirrors their result so Drizzle can type the queries.
 */

import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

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

/**
 * The GitHub issue that reports the problems of one host of one repository.
 * `state` is 'open', 'fixed' (the app closed it) or 'dismissed' (a person
 * closed it); `signature` fingerprints the problems it last reported.
 */
export const suiteIssues = sqliteTable(
  'suite_issues',
  {
    repo: text('repo').notNull(),
    host: text('host').notNull(),
    number: integer('number').notNull(),
    state: text('state').notNull(),
    signature: text('signature').notNull(),
  },
  (table) => [primaryKey({ columns: [table.repo, table.host] })],
);

/**
 * The GitHub issue that tracks one check of one host of one repository.
 * `state` is 'open', 'fixed' (the app closed it), 'dismissed' (a person closed
 * it) or 'opening' (a claim); `signature` fingerprints the problems it last
 * reported and `reopens` counts how often the app reopened it after a person
 * closed it.
 */
export const suiteCheckIssues = sqliteTable(
  'suite_check_issues',
  {
    repo: text('repo').notNull(),
    host: text('host').notNull(),
    check_id: text('check_id').notNull(),
    number: integer('number').notNull(),
    state: text('state').notNull(),
    signature: text('signature').notNull(),
    reopens: integer('reopens').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.repo, table.host, table.check_id] }),
    index('idx_suite_check_issues_number').on(table.repo, table.number),
  ],
);

/** Every issue the app opened on GitHub, one row per issue number, with the check it reported. */
export const suiteIssueHistory = sqliteTable(
  'suite_issue_history',
  {
    repo: text('repo').notNull(),
    host: text('host').notNull(),
    number: integer('number').notNull(),
    state: text('state').notNull(),
    opened_at: text('opened_at').notNull(),
    checks: text('checks').notNull().default('[]'),
    check_id: text('check_id').notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.repo, table.host, table.number] }),
    index('idx_suite_issue_history_host').on(
      table.repo,
      table.host,
      sql`${table.opened_at} DESC`,
      sql`${table.number} DESC`,
    ),
    index('idx_suite_issue_history_number').on(table.repo, table.number),
  ],
);

/** The id GitHub gave a webhook delivery, kept so a retried delivery is not handled twice. */
export const webhookDeliveries = sqliteTable(
  'webhook_deliveries',
  {
    delivery_id: text('delivery_id').primaryKey(),
    received_at: text('received_at').notNull(),
  },
  (table) => [index('idx_webhook_deliveries_received').on(table.received_at)],
);

/**
 * A scan waiting for the scan queue (see `repositories/pending-scans.ts`): the newest job of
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
