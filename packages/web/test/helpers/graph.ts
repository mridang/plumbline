import { createDatabase } from '@/domain/db';
import { Services } from '@/domain/services';
import { APP_MIGRATIONS } from './db/migrations';
import { sqliteD1 } from './db/sqlite-d1';
import type { Database } from '@/domain/db';
import type { ServiceEnv } from '@/domain/services';

/**
 * The services of a test: every repository and service over a fresh in-memory
 * database with the app's migrations applied.
 *
 * @param env - the settings the services are built from
 * @returns the services
 */
export function testServices(env: ServiceEnv = {}): Services {
  return new Services(createDatabase(sqliteD1(...APP_MIGRATIONS).d1), env);
}

/** The settings a test graph is built from when none are given, one object so that a graph is found again. */
const NO_SETTINGS: ServiceEnv = {};

/** One graph for each database of a test, so every use of it is the same repositories. */
const GRAPHS = new WeakMap<Database, Services>();

/**
 * The services over a database a test already made, built once for it. A test
 * that seeds or reads rows reaches the repositories through them, as the app
 * does, instead of constructing a repository of another area.
 *
 * @param db - the database
 * @returns the services over it
 */
export function graphOf(db: Database): Services {
  const known = GRAPHS.get(db);
  if (known) {
    return known;
  }
  const made = new Services(db, NO_SETTINGS);
  GRAPHS.set(db, made);
  return made;
}
