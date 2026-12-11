/**
 * @packageDocumentation
 *
 * A Cloudflare Rate Limiting binding behind the core `Limiter` interface.
 *
 * ## Example
 *
 * ```ts
 * import { BindingLimiter } from '@/lib/cloudflare/limiter';
 *
 * const limiter = new BindingLimiter(env.RL_ADDRESS);
 * if (!(await limiter.limit(clientAddress))) {
 *   return new Response('Too many requests', { status: 429 });
 * }
 * ```
 */

export { BindingLimiter } from './limiter';
export type { LimitBinding } from './limiter';
