/**
 * @packageDocumentation
 *
 * The edge limiter over Cloudflare's rate limiting bindings and the request classes it counts.
 */

export { GENERIC_CLASSES } from './limit/classes';
export type { ClassSpec, EdgeLimits } from './limit/classes';
export { GenericRequestClasses } from './limit/generic';
export { EdgeLimiter, OVERALL_BINDING } from './limit/limiter';
export type { EdgeLimitEnv } from './limit/limiter';
