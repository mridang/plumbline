/**
 * @packageDocumentation
 *
 * Writing server-sent events: the frames and heartbeats that go down an event
 * stream, and the headers the stream is sent with.
 */

/**
 * A server-sent event.
 *
 * @public
 */
export interface SseFrame {
  /** The event name; omitted for the default `message` event. */
  readonly event?: string;
  /** The event id, which the browser sends back as `Last-Event-ID`. */
  readonly id?: string | number;
  /** The payload, serialised to a single line of JSON. */
  readonly data?: unknown;
}

/**
 * The headers every event stream is sent with.
 *
 * @public
 */
export const SSE_HEADERS = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
} as const;

/**
 * Encodes server-sent events for the wire.
 *
 * @public
 */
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
