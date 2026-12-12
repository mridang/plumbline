/**
 * @packageDocumentation
 *
 * The `UserHub` Durable Object: one per person, it holds the open
 * server-sent-event streams of the browsers they have open and pushes what
 * happens to their sites to them. It stores nothing itself; the `live_events`
 * log in D1 is the source of truth, so a client that reconnects is replayed
 * from the log after the position it last saw.
 *
 * It reads the `live_events` table directly (a pure library cannot reach into
 * the domain), and sends each event's stored JSON as it was recorded.
 */

import { DurableObject } from 'cloudflare:workers';
import { SSE_HEADERS, SseEncoder } from '../encoder';
import { SseResume } from './resume';

/** The most missed facts replayed to a reconnecting client before it must reload. */
export const MAX_REPLAY = 500;

/** The frames a stream may have queued before its client is considered too slow. */
const MAX_BACKLOG = MAX_REPLAY + 64;

/** How often idle streams are pinged, in milliseconds. */
const HEARTBEAT_MS = 30_000;

/** A recorded fact and its position in the log. */
interface LogRow {
  /** The fact's position in the log. */
  readonly id: number;
  /** The fact, as JSON. */
  readonly payload: string;
}

/** Holds a person's open event streams and pushes new facts to them. */
export class UserHub extends DurableObject<CloudflareEnv> {
  /** The open streams. */
  protected clients = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  /** The last position sent to the open streams. */
  protected position = 0;
  /** The person the hub belongs to. */
  protected person: string | null = null;
  /** Turns frames into bytes. */
  private readonly encoder = new TextEncoder();
  /** Writes server-sent events. */
  private readonly sse = new SseEncoder();
  /** Reads where a client resumes. */
  private readonly resumes = new SseResume();
  /** The heartbeat timer, while streams are open. */
  protected timer: ReturnType<typeof setInterval> | null = null;

  /**
   * Open an event stream, replaying what the client missed.
   * @param request - The stream request, naming the repository in its path's last segment.
   * @returns The streaming response.
   */
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const userId = decodeURIComponent(
      url.pathname.split('/').findLast(Boolean) ?? '',
    );
    if (userId === '') {
      return new Response('Missing person.', { status: 400 });
    }
    this.person = userId;
    const resume = this.resumes.parse(
      request.headers.get('Last-Event-ID'),
      url.searchParams.get('after'),
    );
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>(
      undefined,
      { highWaterMark: MAX_BACKLOG },
    );
    const writer = writable.getWriter();

    // A client with nothing seen is a fresh page load: it already has the
    // current state, so it gets only what happens next, not the whole log.
    const start = resume ?? (await this.latest(userId));
    const missed =
      resume === null ? [] : await this.since(userId, resume, MAX_REPLAY + 1);
    const overflowed = missed.length > MAX_REPLAY;
    const sent = overflowed
      ? await this.latest(userId)
      : (missed.at(-1)?.id ?? start);
    if (overflowed) {
      this.write(
        writer,
        this.sse.frame({ event: 'reset', id: sent, data: {} }),
      );
    } else {
      // eslint-disable-next-line functional/no-loop-statements -- the loop only writes each missed fact to the stream, in order
      for (const row of missed) {
        this.write(writer, this.eventFrame(row));
      }
    }
    this.position = Math.max(this.position, sent);
    this.clients = new Set([...this.clients, writer]);
    // A client that goes away (a closed tab, a dropped connection) ends the
    // writer; let go of it at once, not at the next ping or event.
    void writer.closed.catch(() => undefined).then(() => this.release(writer));
    this.startHeartbeat();
    return new Response(readable, { headers: SSE_HEADERS });
  }

  /**
   * Push facts recorded since the last position to every open stream.
   * @param userId - The repository whose log grew.
   */
  async notify(userId: string): Promise<void> {
    if (this.clients.size === 0) {
      return;
    }
    const fresh = await this.since(userId, this.position, MAX_REPLAY);
    // eslint-disable-next-line functional/no-loop-statements -- the loop only pushes each fact to the open streams, in order
    for (const row of fresh) {
      this.broadcast(this.eventFrame(row));
      this.position = row.id;
    }
  }

  /** Ping every open stream, dropping the ones that have closed. */
  heartbeat(): void {
    this.broadcast(this.sse.heartbeat());
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }

  /**
   * Forget a writer whose client has gone, and stop pinging when none is left.
   *
   * @param writer - the stream to release
   */
  private release(writer: WritableStreamDefaultWriter<Uint8Array>): void {
    this.clients = new Set(
      [...this.clients].filter((client) => client !== writer),
    );
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }

  /**
   * The facts recorded after a position.
   *
   * @param userId - the person
   * @param after - the position to start after
   * @param limit - the most facts to return
   * @returns the facts after the position
   */
  private async since(
    userId: string,
    after: number,
    limit: number,
  ): Promise<readonly LogRow[]> {
    const { results } = await this.env.DB.prepare(
      'select id, payload from live_events where user_id = ?1 and id > ?2 order by id asc limit ?3',
    )
      .bind(Number(userId), after, limit)
      .all<LogRow>();
    return results;
  }

  /**
   * The position of the newest fact.
   *
   * @param userId - the person
   * @returns the position of the newest fact
   */
  private async latest(userId: string): Promise<number> {
    const row = await this.env.DB.prepare(
      'select max(id) as id from live_events where user_id = ?1',
    )
      .bind(Number(userId))
      .first<{
        /** The fact's position in the log. */
        id: number | null;
      }>();
    return row?.id ?? 0;
  }

  /**
   * One fact as a server-sent event.
   *
   * @param row - the fact
   * @returns the wire text of the fact
   */
  private eventFrame(row: LogRow): string {
    return this.sse.frame({
      event: 'live',
      id: row.id,
      data: JSON.parse(row.payload),
    });
  }

  /**
   * Write a frame to one stream.
   *
   * @param writer - the stream to write to
   * @param frame - the wire text to write
   */
  private write(
    writer: WritableStreamDefaultWriter<Uint8Array>,
    frame: string,
  ): void {
    writer.write(this.encoder.encode(frame)).catch(() => {
      this.release(writer);
    });
  }

  /**
   * Write a frame to every open stream.
   *
   * @param frame - the wire text to write
   */
  private broadcast(frame: string): void {
    const writers = [...this.clients];
    const full = (writer: WritableStreamDefaultWriter<Uint8Array>): boolean =>
      writer.desiredSize === null || writer.desiredSize <= 0;
    this.clients = new Set(writers.filter((writer) => !full(writer)));
    // eslint-disable-next-line functional/no-loop-statements -- the loop only writes to the open streams and aborts the slow ones
    for (const writer of writers) {
      if (full(writer)) {
        writer.abort().catch(() => undefined);
      } else {
        this.write(writer, frame);
      }
    }
  }

  /** Start pinging idle streams. */
  private startHeartbeat(): void {
    this.timer ??= setInterval(() => this.heartbeat(), HEARTBEAT_MS);
  }

  /** Stop pinging when no stream is open. */
  private stopHeartbeat(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
