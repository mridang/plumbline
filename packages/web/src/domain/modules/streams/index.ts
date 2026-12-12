/**
 * @packageDocumentation
 *
 * The plumbing of the live event stream that is neither the facts nor the hub:
 * the frames and headers of a server-sent event stream, the position a
 * reconnecting client resumes from, opening a person's stream from their hub,
 * and waking that hub when its log grew. The Durable Object hub itself lives
 * in `src/domain/worker/user-hub.ts`, so nothing built for the pages imports
 * `cloudflare:workers`. The module owns no tables and needs nothing from other
 * modules.
 *
 * @example
 * ```ts
 * import { HubEventStreams, SseResume } from '@/domain/modules/streams';
 *
 * const resume = new SseResume().parse(request.headers.get('last-event-id'));
 * return new HubEventStreams(hubs).open(String(userId), resume);
 * ```
 */

export { Broadcaster, HubEventStreams, SseEncoder, SseResume } from './service';
export { SSE_HEADERS } from './model';
export type { EventStreams, HubNamespace, HubStub, SseFrame } from './model';
