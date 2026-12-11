/**
 * @packageDocumentation
 *
 * What an edge cache policy is built from: which pages the edge may keep,
 * which query parameters they may carry, how long, and the names that key them.
 */

/**
 * What an {@link EdgeCachePolicy} is built from.
 *
 * @public
 */
export interface EdgeCachePolicyOptions {
  /** The pages the edge may keep a copy of. */
  readonly pages: ReadonlySet<string>;
  /** The query parameter names a kept page may carry. */
  readonly queryParams: ReadonlySet<string>;
  /** How long the edge may keep a page before asking the app again, in seconds. */
  readonly ttlSeconds: number;
  /** The name of the cookie that carries a session, or undefined for an app with no sign-in. */
  readonly sessionCookie?: string;
  /** A name for the site, part of the keys of its copies. */
  readonly siteName: string;
}
