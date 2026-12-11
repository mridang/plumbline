/**
 * @packageDocumentation
 *
 * The app's database client over D1, behind the core {@link Database} interface.
 * The client is made once by the caller (with `databases.create`) and handed
 * in, so this class only carries it to the code that queries it.
 */

import type { Database } from '@/lib/core';

/**
 * Gives the client made over a D1 binding.
 *
 * @typeParam C - the client type, such as the Drizzle client over the binding
 * @public
 */
export class D1Connection<C> implements Database<C> {
  /**
   * Make the connection over a client already made for the D1 binding.
   *
   * @param db - the client over the D1 binding
   */
  public constructor(private readonly db: C) {}

  /**
   * The client to query.
   *
   * @returns the client over the D1 binding
   */
  public client(): C {
    return this.db;
  }
}
