/**
 * @packageDocumentation
 *
 * A Drizzle client bound to a D1 database, typed against the schema the caller supplies, and the interface of what makes them.
 */

import type { DrizzleD1Database } from 'drizzle-orm/d1';

/**
 * A Drizzle client bound to a D1 database, typed against the schema `S`.
 *
 * @public
 */
export type Database<
  S extends Record<string, unknown> = Record<string, unknown>,
> = DrizzleD1Database<S> & {
  /** The raw D1 binding the client was made from. */
  $client: D1Database;
};

/**
 * Makes database clients.
 *
 * @public
 */
export interface DatabaseFactory {
  /**
   * Wrap a raw D1 binding in a typed client for the given schema.
   *
   * @param d1 - the D1 binding
   * @param schema - the app's tables
   * @returns a typed Drizzle client
   */
  create<S extends Record<string, unknown>>(
    d1: D1Database,
    schema: S,
  ): Database<S>;
}
