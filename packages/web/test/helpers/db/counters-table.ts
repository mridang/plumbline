/**
 * @packageDocumentation
 *
 * The one table the rate limit store needs, as SQL, so that the tests of
 * `lib/cloudflare` and `utils` run without the app's migrations.
 */

/** Creates the `rate_limits` table the D1 rate limit store counts in. */
export const RATE_LIMITS_TABLE = `CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
)`;
