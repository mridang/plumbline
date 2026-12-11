/**
 * @packageDocumentation
 *
 * The app's database client, whatever the platform stores its data in. A
 * platform supplies the client once; the code that queries it depends on this
 * interface only.
 */

/**
 * Gives the database client the app queries.
 *
 * @typeParam C - the client type, such as a typed query builder
 * @public
 */
export interface Database<C> {
  /**
   * The client to query.
   *
   * @returns the database client
   */
  client(): C;
}
