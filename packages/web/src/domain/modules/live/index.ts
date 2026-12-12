/**
 * @packageDocumentation
 *
 * The live dashboard's facts: what a check began or found is stored in a
 * person's log (`live_events`, this module's table), announced to the browsers
 * they have open through their hub, and pushed to their devices when the
 * change is worth it. Everyone who can see a site is told, not only the person
 * it belongs to. The Durable Object hub is exported by `worker-extras.ts` from
 * `src/domain/worker/user-hub.ts`, so nothing built for the pages imports
 * `cloudflare:workers`.
 *
 * The module imports no other module: where a site's check state is written,
 * who can see a repository and the push subscriptions come in through ports.
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import type { Live } from '@/domain/modules/live';
 *
 * async function check(live: Live, userId: number, now: string) {
 *   await live.started(userId, { host: 'example.com', repo: null }, now);
 * }
 * ```
 */

export { LiveService } from './service';
export type { Live, LiveSite, HubNotifier } from './model';
export type { Counts, RepoAudience, SiteMarks, Subscriptions } from './ports';
