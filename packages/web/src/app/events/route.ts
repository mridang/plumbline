/**
 * What happens to the sites the signed-in person can see, as server-sent
 * events. A stream of its own protocol, not a REST resource, so it sits outside
 * `/api` (as the other streams of the sibling apps do).
 *
 *   GET /events → 200 text/event-stream (401 without a session).
 *
 * One stream per open dashboard, served by the person's `UserHub`. A client
 * that reconnects is replayed what it missed (`Last-Event-ID`, or `after`).
 */

import { runtime } from '@/lib/cloudflare';
import { services } from '@/domain/services';
import { HubEventStreams, SseResume } from '@/domain/modules/streams';
import type { HubNamespace } from '@/domain/modules/streams';

export const dynamic = 'force-dynamic';

/** Reads where a reconnecting client wants to resume. */
const resumes = new SseResume();

/** Stream the person's events, resuming after the position the client last saw. */
export async function GET(request: Request): Promise<Response> {
  const auth = await services().guards.api.requireLiveUid(request);
  if (!auth.ok) {
    return auth.response;
  }
  return new HubEventStreams(
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the Durable Object binding is typed for no methods; the hub's own namespace type is the contract this app wrote
    runtime.env().USER_HUB as unknown as HubNamespace,
  ).open(
    String(auth.value),
    resumes.parse(
      request.headers.get('last-event-id'),
      new URL(request.url).searchParams.get('after'),
    ),
  );
}
