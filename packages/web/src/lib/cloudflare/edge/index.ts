/**
 * @packageDocumentation
 *
 * The edge limiter over Cloudflare's rate limiting bindings and the request classes it counts.
 */

export type {
  ClassSpec,
  EdgeLimits,
  GenericClass,
  GenericPaths,
} from './limit/classes';
export { GenericRequestClasses } from './limit/generic';
export { EdgeLimiter } from './limit/limiter';
export type { EdgeLimitEnv } from './limit/limiter';
