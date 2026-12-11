/**
 * @packageDocumentation
 *
 * The tables of this area. The server-side runs of the checks: their issues, webhook deliveries and the queue of scans.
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
