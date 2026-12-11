/**
 * @packageDocumentation
 *
 * The id of a push subscription as it appears in a path such as
 * `/api/users/self/push/subscriptions/{id}`: the lowercase hex SHA-256 of its
 * endpoint. The endpoint itself is a long, secret-ish URL that does not belong
 * in a path, and a browser can always recompute the id from the subscription it
 * holds.
 */

/** The pattern of a subscription id: 64 lowercase hex digits. */
const SUBSCRIPTION_ID_PATTERN = /^[0-9a-f]{64}$/u;

/**
 * Works out and checks subscription ids.
 *
 * @public
 */
export class SubscriptionIds {
  /**
   * Whether `id` has the shape of a subscription id: 64 lowercase hex digits.
   *
   * @param id - the id from a path
   * @returns `true` when `id` has the shape of a subscription id: 64 lowercase hex digits
   */
  public isValid(id: string): boolean {
    return SUBSCRIPTION_ID_PATTERN.test(id);
  }

  /**
   * The id for a subscription `endpoint`.
   *
   * @param endpoint - the subscription endpoint
   * @returns the lowercase hex SHA-256 of the endpoint
   */
  public async idFor(endpoint: string): Promise<string> {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(endpoint),
    );
    return Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
  }

  /**
   * The stored endpoint whose id is `id`, if there is one. The id is a hash, so
   * it cannot be looked up directly; the table is small (one row per installed
   * browser).
   *
   * @param endpoints - the stored endpoints
   * @param id - the id from the path
   * @returns the endpoint whose id is `id`, or `undefined`
   */
  public async endpointFor(
    endpoints: readonly string[],
    id: string,
  ): Promise<string | undefined> {
    const ids = await Promise.all(
      endpoints.map(async (endpoint) => this.idFor(endpoint)),
    );
    return endpoints.find((_endpoint, index) => ids[index] === id);
  }
}
