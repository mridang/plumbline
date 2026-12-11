/**
 * @packageDocumentation
 *
 * The edge limiter. It sorts each request into a class (by the app's rule, or by
 * the generic paths of the site), counts it against that class's Workers Rate
 * Limiting binding and refuses it when it is over the limit. The parts:
 *
 * - `classes.ts` holds the types: a {@link ClassSpec} per class, the {@link EdgeLimits}
 *   the app writes, and the {@link GenericPaths} that name the site's standard paths.
 * - `generic.ts`, {@link GenericRequestClasses}, sorts the standard paths into their
 *   generic classes (static files, the API, the cover page, discovery and reports).
 * - `keys.ts`, {@link CounterKeys}, makes the key that is counted: the address, the
 *   person's session cookie or the token.
 * - `refusal.ts`, {@link RefusalResponses}, writes the refusal in the style the class asks for.
 * - `limiter.ts`, {@link EdgeLimiter}, puts them together. It fails open, so a missing
 *   or failing binding lets the request through.
 *
 * ```ts
 * import { EdgeLimiter } from '@/lib/cloudflare';
 *
 * const limiter = new EdgeLimiter({
 *   limits: {
 *     classify: (request) =>
 *       new URL(request.url).pathname.startsWith('/login') ? 'login' : undefined,
 *     classes: {
 *       login: {
 *         binding: 'LOGIN_LIMITER',
 *         counted: 'address',
 *         periodSeconds: 60,
 *         style: 'problem',
 *       },
 *     },
 *     sessionCookie: undefined,
 *   },
 * });
 *
 * export default {
 *   async fetch(request: Request, env: Record<string, unknown>) {
 *     const refused = await limiter.refusal(request, env);
 *     return refused ?? handle(request);
 *   },
 * };
 * ```
 *
 * `handle` stands for the app's own handler.
 */

export type {
  ClassSpec,
  EdgeLimits,
  GenericClass,
  GenericPaths,
} from './classes';
export { GenericRequestClasses } from './generic';
export { EdgeLimiter } from './limiter';
export type { EdgeLimitEnv } from './options';
