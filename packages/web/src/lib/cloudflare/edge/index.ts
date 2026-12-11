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
} from './limit';
export { GenericRequestClasses } from './limit';
export { EdgeLimiter } from './limit';
export type { EdgeLimitEnv } from './limit';
