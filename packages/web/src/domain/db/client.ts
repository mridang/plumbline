/**
 * @packageDocumentation
 *
 * plumbline's Drizzle client: the generic {@link databases} from
 * `lib/core/db/client` bound to this app's schema. This is where the app's
 * tables meet the library, so `lib/core` never imports the schema. Code with a
 * request context uses {@link getDatabase}; code handed a binding (a test) uses
 * {@link createDatabase}.
 */

import { databases, runtime } from '@/lib/cloudflare';
import { authTables } from '../modules/identity/schema';
import {
  users,
  domains,
  reports,
  githubLinks,
  githubInstallations,
  githubRepos,
  suiteRuns,
  previewReports,
  userRepositories,
  disabledRepos,
  configDisabledRepos,
  deployUrlGaps,
  liveEvents,
  pushSubscriptions,
  suiteIssues,
  suiteCheckIssues,
  suiteIssueHistory,
  webhookDeliveries,
  pendingScans,
} from './schema';
import type { Database as GenericDatabase } from '@/lib/cloudflare';

/** Drizzle takes every table as one object. */
const schema = {
  ...authTables,
  users,
  domains,
  reports,
  githubLinks,
  githubInstallations,
  githubRepos,
  suiteRuns,
  previewReports,
  userRepositories,
  disabledRepos,
  configDisabledRepos,
  deployUrlGaps,
  liveEvents,
  pushSubscriptions,
  suiteIssues,
  suiteCheckIssues,
  suiteIssueHistory,
  webhookDeliveries,
  pendingScans,
};

/** A Drizzle client typed against plumbline's schema. */
export type Database = GenericDatabase<typeof schema>;

/** Wrap a raw D1 binding in a client typed against plumbline's schema. */
export function createDatabase(d1: D1Database): Database {
  return databases.create(d1, schema);
}

/** One client for each D1 binding, so the same binding always gives the same client. */
const clients = new WeakMap<D1Database, Database>();

/**
 * A typed Drizzle client bound to the request's D1 binding. The client is
 * made once for each binding and handed out again, because the service graph
 * is kept for each client: a new client on every call would build a new graph
 * on every call and lose what the services keep for the request.
 *
 * @returns the client of the request's binding
 */
export function getDatabase(): Database {
  const binding = runtime.db();
  const known = clients.get(binding);
  if (known) {
    return known;
  }
  const made = createDatabase(binding);
  clients.set(binding, made);
  return made;
}
