/**
 * @packageDocumentation
 *
 * Counts requests per key and decides whether one more is allowed.
 */

/**
 * Decides whether a request under a key may go ahead.
 *
 * @typeParam Key - what requests are counted under, such as an address
 * @typeParam Decision - the answer, such as allowed or refused with a wait
 * @public
 */
export interface Limiter<Key, Decision> {
  /**
   * Count one request under the key and say what to do with it.
   *
   * @param key - what the request is counted under
   * @returns the decision for the request
   */
  limit(key: Key): Promise<Decision>;
}
