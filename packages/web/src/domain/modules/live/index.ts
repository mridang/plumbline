/**
 * @packageDocumentation
 *
 * The live dashboard: the service that stores and announces what a check
 * found. The Durable Object hub is exported by `worker-extras.ts`, not here, so
 * that nothing built for the pages imports `cloudflare:workers`.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import type { Live } from '@/domain/modules/live';
 * ```
 */

export { LiveService } from './service';
export type { Live } from './service';
export type { HubNamespace } from './hub/broadcaster';
export { Broadcaster } from './hub/broadcaster';
export type { HubNotifier } from './service';
export { HubEventStreams } from './hub/opener';
export { SseResume } from './hub/resume';
export { browserEnvironment, keepStreamWhileVisible } from './connection';
export { applyEvent, parseEvent } from './events';
export type { Counts, RepoAudience, SiteMarks, Subscriptions } from './ports';
