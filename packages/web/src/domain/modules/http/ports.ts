/**
 * @packageDocumentation
 *
 * What the outbound client needs from outside: the `fetch` it wraps, which
 * is the platform's own in the Worker and a real function of the test's own
 * in tests.
 */

/** A `fetch` the outbound client sends its requests through. */
export type Fetcher = typeof fetch;
