import { d1Engine } from './d1-engine';
import { migrationSql } from './migrations';

export {
  d1Engine,
  installCloudflareContext,
  settleBackground,
} from './d1-engine';
import type { SqliteD1 } from './d1-engine';

export type { SqliteD1 } from './d1-engine';

/**
 * A stand-in for a D1 binding backed by an in-memory SQLite database with the
 * named migration files applied, enough for Drizzle's D1 driver and for the
 * rate limiter: `prepare`, `bind`, `run`, `all`, `raw`, `first`, and `batch`
 * (one transaction, rolled back if any statement fails, as D1 does).
 */
export function sqliteD1(...migrations: readonly string[]): SqliteD1 {
  return d1Engine(...migrations.map((name) => migrationSql(name)));
}
