/**
 * @packageDocumentation
 *
 * The features of a site: the steps a request passes through, in order, until
 * one answers it. {@link RefuseOverLimit} turns away a caller over a rate limit,
 * {@link ServeAssets} answers the static files with a rule of their own,
 * {@link ServeStandard} answers the standard files, the health check and the
 * violation reports, and {@link ServePage} is the last step, which answers a page
 * from the edge copy or from the app. Each feature either answers the request or
 * hands it on with `next`, and {@link WebShell} puts them in that order.
 *
 * The folder holds one file per feature: `refuse.ts`, `assets.ts`, `standard.ts`
 * and `page.ts`.
 *
 * @example
 * ```ts
 * import { ServeStandard } from '@/lib/web/features';
 * import { Site } from '@/lib/web/site';
 *
 * const site = new Site<Env, Ctx>().use(
 *   new ServeStandard<Env, Ctx>({ files, health, reports, security }),
 * );
 * ```
 */

export { RefuseOverLimit } from './refuse';
export { ServeAssets } from './assets';
export { ServeStandard } from './standard';
export type { StandardAnswers } from './standard';
export { ServePage } from './page';
export type { PageParts } from './page';
