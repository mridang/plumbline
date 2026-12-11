/**
 * @packageDocumentation
 *
 * Rate limiting with fixed windows, and the one port every limit in the app
 * counts through. A {@link RateLimit} says how many hits a window allows;
 * {@link RateLimiter.check} records one hit for a subject (a user, a client, an
 * address) and answers whether it may go ahead. Where the counters live is a
 * {@link RateLimitStore}: plain Node objects in {@link MemoryRateLimitStore},
 * a shared database in production. Which one the app uses is chosen in one
 * place (the app's own limits module), so nothing that limits a request knows.
 *
 * Fixed windows are coarse (a burst can straddle two windows and briefly see
 * twice the limit) but they are cheap and predictable, which is what protects a
 * small app from a runaway client.
 *
 * The folder has three parts. `types` holds the contracts: the limit, the
 * decision, the counter, the clock and the store. `memory` holds the in-memory
 * store. `limiter` holds {@link RateLimiter}, which counts hits through any store.
 *
 * ```ts
 * import { MemoryRateLimitStore, RateLimiter } from '@/utils/limit';
 * import type { RateClock } from '@/utils/limit';
 *
 * const clock: RateClock = { nowSeconds: () => Math.floor(Date.now() / 1000) };
 * const limiter = new RateLimiter(new MemoryRateLimitStore(), clock);
 *
 * const decision = await limiter.check(
 *   { name: 'mcp-tool-call', limit: 60, windowSeconds: 60 },
 *   userId,
 * );
 * if (!decision.allowed) {
 *   // Tell the caller to wait `decision.retryAfterSeconds` seconds.
 * }
 * ```
 */
export type {
  RateClock,
  RateCounter,
  RateDecision,
  RateLimit,
  RateLimitStore,
} from './types';
export { MemoryRateLimitStore } from './memory';
export { RateLimiter } from './limiter';
