/**
 * @packageDocumentation
 *
 * Where every limit in the app is counted, in one place. The libraries and the
 * features that limit something (the OAuth endpoints, the MCP calls, the scan
 * cooldown) know only the port in `utils/limit`; this file is the one that
 * picks what stands behind it. To count somewhere else (another database, a
 * cache, memory), change `rateStore` and nothing else.
 */

import { D1RateLimitStore } from '@/lib/cloudflare';
import { getDatabase } from '@/domain/db';
import type { Database } from '@/domain/db';
import type { RateLimitStore } from '@/utils/limit';

/**
 * Where the counters live: the app's database, so every Worker instance sees
 * the same counts.
 *
 * @param db - the database that holds the counters; the app's own by default
 * @returns the store
 */
export function rateStore(db: Database = getDatabase()): RateLimitStore {
  return new D1RateLimitStore(db.$client);
}
