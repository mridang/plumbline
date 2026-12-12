/**
 * @packageDocumentation
 *
 * Opens a person's server-sent-event stream from its hub.
 */

import { SSE_HEADERS } from '../encoder';
import type { HubNamespace } from './broadcaster';
import type { EventStreams } from './streams';

/**
 * Opens event streams from the hubs of one namespace.
 *
 * @public
 */
export class HubEventStreams implements EventStreams {
  /**
   * Make the opener.
   *
   * @param hubs - the hub namespace, one object per person id
   */
  public constructor(private readonly hubs: HubNamespace) {}

  /**
   * Ask the person's hub for an event stream, resuming after a position.
   *
   * @param userId - the person to stream
   * @param resume - the last sequence number the client has seen, or `null`
   * @returns the streaming response
   */
  public async open(userId: string, resume: number | null): Promise<Response> {
    const hub = this.hubs.get(this.hubs.idFromName(userId));
    const upstream = await hub.fetch(
      `https://hub.internal/events/people/${encodeURIComponent(userId)}`,
      { headers: resume === null ? {} : { 'Last-Event-ID': String(resume) } },
    );
    return new Response(upstream.body, { headers: SSE_HEADERS });
  }
}
