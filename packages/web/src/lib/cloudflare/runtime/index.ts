/**
 * @packageDocumentation
 *
 * The Worker runtime: the bindings of the request, the public origin and work that outlives a response.
 */

export { runtime } from './cloudflare';
export { appOrigins } from './origin';
export type { OriginResolver } from './resolver';
