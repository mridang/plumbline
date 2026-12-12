/**
 * @packageDocumentation
 *
 * The server side of the live stream outside the hub itself: waking a
 * person's hub when its log grew, opening a person's stream from the hub,
 * reading where a reconnecting client wants to resume, and writing the frames
 * that go down a stream.
 */

import { errorMessage, logWarn } from '@/utils/log';

import { SSE_HEADERS } from './model';
import type { EventStreams, HubNamespace, SseFrame } from './model';
import type { Channel } from '@/lib/core';

/** A string of digits and nothing else. */
const DIGITS_ONLY = /^\d+$/u;

/** Encodes server-sent events for the wire. */
export class SseEncoder {
  /**
   * Encode an event for the wire: the `id:`, `event:` and `data:` lines
   * followed by a blank line.
   *
   * @param frame - the event to encode
   * @returns the wire text of the event
   */
  public frame(frame: SseFrame): string {
    const lines = [
      ...(frame.id === undefined ? [] : [`id: ${frame.id}`]),
      ...(frame.event === undefined ? [] : [`event: ${frame.event}`]),
      ...(frame.data === undefined
        ? []
        : [`data: ${JSON.stringify(frame.data)}`]),
    ];
    return `${lines.join('\n')}\n\n`;
  }

  /**
   * A comment line, followed by a blank line, that keeps idle connections open.
   *
   * @returns a comment line and a blank line
   */
  public heartbeat(): string {
    return ': heartbeat\n\n';
  }
}

/** Reads the position a reconnecting client has reached. */
export class SseResume {
  /**
   * Read where a reconnecting client wants to resume.
   *
   * @param lastEventId - the `Last-Event-ID` header, if any
   * @param after - the `after` query parameter, if any
   * @returns the last sequence number the client has seen, or `null` for a
   * client that has seen none and wants only what happens from now on
   */
  public parse(
    lastEventId: string | null | undefined,
    after?: string | null,
  ): number | null {
    const found = [lastEventId, after].find(
      (candidate) =>
        candidate !== undefined &&
        candidate !== null &&
        DIGITS_ONLY.test(candidate.trim()),
    );
    return found === undefined || found === null ? null : Number(found.trim());
  }
}

/** Opens event streams from the hubs of one namespace. */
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

/** Wakes a person's hub after facts were recorded. The message is the person's id. */
export class Broadcaster {
  /**
   * Make a broadcaster.
   *
   * @param channel - the channel that reaches each person's hub
   */
  constructor(private readonly channel: Channel<string>) {}

  /**
   * Wake the person's hub. The facts are already recorded when this runs,
   * so a hub that cannot be reached is logged and never fails the caller.
   *
   * @param userId - the person whose log grew
   */
  async notify(userId: string): Promise<void> {
    try {
      await this.channel.publish(userId);
    } catch (error) {
      logWarn({
        event: 'broadcast.failed',
        user_id: userId,
        error: errorMessage(error),
      });
    }
  }
}
