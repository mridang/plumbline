/**
 * @packageDocumentation
 *
 * A place to keep responses close to the visitor, if the platform has one.
 */

/**
 * Gives the platform's response cache, when the platform has one.
 *
 * @typeParam C - the cache type the platform offers
 * @public
 */
export interface CacheProvider<C> {
  /**
   * The cache, or `undefined` where the platform has none, such as plain Node.
   *
   * @returns the cache, or `undefined`
   */
  cache(): C | undefined;
}
