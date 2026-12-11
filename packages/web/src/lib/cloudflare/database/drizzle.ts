/**
 * @packageDocumentation
 *
 * Makes Drizzle clients over D1.
 */

import { drizzle } from 'drizzle-orm/d1';
import type { Database, DatabaseFactory } from './factory';

/**
 * Makes Drizzle clients over D1.
 *
 * @public
 */
export class DrizzleD1Factory implements DatabaseFactory {
  /**
   * Wrap a raw D1 binding in a typed Drizzle client for the given schema. The
   * schema is passed in (the app binds its own) so this stays free of any one
   * app's tables.
   *
   * @param d1 - the D1 binding
   * @param schema - the app's tables
   * @returns a typed Drizzle client
   */
  public create<S extends Record<string, unknown>>(
    d1: D1Database,
    schema: S,
  ): Database<S> {
    return drizzle(d1, { schema });
  }
}

/**
 * The database factory the app uses.
 *
 * @public
 */
export const databases: DatabaseFactory = new DrizzleD1Factory();
