/**
 * @packageDocumentation
 *
 * The fixed limits and sets an edge cache policy checks requests against: the
 * local addresses a developer reaches the Worker on, the largest number and
 * length of query parameters a kept page may carry, and the response types
 * worth keeping.
 */

/** A port at the end of a `Host` header value, such as `:8787`. */
export const HOST_PORT_SUFFIX = /:\d+$/u;
/** A caller address in `127.0.0.0/8`, bare or IPv4-mapped. */
export const LOOPBACK_IPV4_CALLER = /^(::ffff:)?127\./u;

/** The most query parameters a kept page may carry. */
export const MAX_PARAMS = 8;
/** The longest value a parameter of a kept page may have. */
export const MAX_VALUE_LENGTH = 64;
/** Addresses a developer reaches the Worker on; what they see is never kept. */
export const LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
]);

/** The kinds of response worth keeping. */
export const STORABLE_TYPES: readonly string[] = [
  'text/html',
  'application/rss+xml',
];
