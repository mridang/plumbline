/**
 * @packageDocumentation
 *
 * The tables of this area. The GitHub App: linked accounts, installations, repositories, the repositories that are switched off, and the deployments that named no address.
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
 * The GitHub account a signed-in person connected. `github_id` is GitHub's
 * stable user id, unique, so one GitHub account is linked to one person.
 */
export const githubLinks = sqliteTable('github_links', {
  user_id: integer('user_id').primaryKey(),
  github_id: integer('github_id').notNull().unique(),
  login: text('login').notNull(),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

/** An installation of the GitHub App, owned by the person who linked it. */
export const githubInstallations = sqliteTable(
  'github_installations',
  {
    installation_id: integer('installation_id').primaryKey(),
    user_id: integer('user_id').notNull(),
    account_login: text('account_login').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_github_installations_user').on(table.user_id)],
);

/** A repository of an installation, with the hosts it is deployed on (a JSON array). */
export const githubRepos = sqliteTable(
  'github_repos',
  {
    installation_id: integer('installation_id').notNull(),
    full_name: text('full_name').notNull(),
    user_id: integer('user_id').notNull(),
    default_branch: text('default_branch').notNull(),
    hosts: text('hosts').notNull(),
    analysed_at: text('analysed_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.installation_id, table.full_name] }),
    index('idx_github_repos_user').on(table.user_id, table.full_name),
    index('idx_github_repos_name').on(table.full_name),
  ],
);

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
