/**
 * @packageDocumentation
 *
 * What the server-sent event streams are made of: the frame, the headers every
 * stream is sent with, and the shape of the Durable Object namespace that holds
 * one hub per person.
 */

/** A server-sent event. */
export interface SseFrame {
  /** The event name; omitted for the default `message` event. */
  readonly event?: string;
  /** The event id, which the browser sends back as `Last-Event-ID`. */
  readonly id?: string | number;
  /** The payload, serialised to a single line of JSON. */
  readonly data?: unknown;
}

/** The headers every event stream is sent with. */
export const SSE_HEADERS = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-cache',
} as const;

/** One person's hub, as far as this app talks to it. */
export interface HubStub {
  /**
   * Tell the hub that its person's log of facts grew.
   *
   * @param userId - the person
   */
  notify(userId: string): Promise<void>;
  /**
   * Ask the hub for an event stream.
   *
   * @param input - the address of the request
   * @param init - the request's headers
   * @returns the streaming response
   */
  fetch(
    input: string,
    init?: { readonly headers?: Readonly<Record<string, string>> },
  ): Promise<Response>;
}

/** The Durable Object namespace holding one hub per person. */
export interface HubNamespace {
  /**
   * The id of the hub called `name`.
   *
   * @param name - the person's id
   * @returns the hub's id
   */
  idFromName(name: string): DurableObjectId | string;
  /**
   * The hub with this id.
   *
   * @param id - the id from {@link HubNamespace.idFromName}
   * @returns the hub
   */
  get(id: DurableObjectId | string): HubStub;
}

/** Opens event streams. */
export interface EventStreams {
  /**
   * Ask the person's hub for an event stream, resuming after a position.
   *
   * @param userId - the person to stream
   * @param resume - the last sequence number the client has seen, or `null`
   * @returns the streaming response
   */
  open(userId: string, resume: number | null): Promise<Response>;
}
