/**
 * @packageDocumentation
 *
 * The caching rules of a site, in two halves. {@link PageCacheControl} tells the
 * browser how long each answer may be kept: personal pages are never shared,
 * a few small files may be kept for a day, and an app can give any path a rule
 * of its own. {@link EdgeCachePolicy} decides what the Worker's edge may keep
 * for signed-out visitors, and under what key, so the page is answered from the
 * edge without waking the app. The rules of a page are never kept by a shared
 * cache when it is personal, and a copy is never a way round the rate limits.
 *
 * The folder holds `control.ts` (the browser rules), `policy.ts` (the edge
 * copies), `options.ts` (what the edge policy is built from) and `constants.ts`
 * (the fixed limits the edge policy checks requests against).
 *
 * @example
 * ```ts
 * import { EdgeCachePolicy, PageCacheControl } from '@/lib/web/cache';
 *
 * const cacheControl = new PageCacheControl({ rules: { '/about': 'public, max-age=600' } });
 * const edgeCache = new EdgeCachePolicy({
 *   pages: new Set(['/', '/about']),
 *   queryParams: new Set(['page']),
 *   ttlSeconds: 300,
 *   sessionCookie: 'session',
 *   siteName: 'example',
 * });
 * ```
 */

export { PageCacheControl } from './control';
export type { PageCacheControlOptions } from './control';
export { EdgeCachePolicy } from './policy';
export type { EdgeCachePolicyOptions } from './options';
