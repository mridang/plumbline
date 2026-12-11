/**
 * @packageDocumentation
 *
 * What a webhook does with one verified delivery before the handler runs: find
 * the handler for its event (or the fallback), parse the body as JSON, and check
 * the payload against the event's schema when the event has its own handler. A
 * delivery nothing handles is answered 202 and ignored; a body that is not JSON,
 * or a payload the schema refuses, is a 400.
 */

import { z } from 'zod';

import type { EventMap, Verified } from './provider';
import type { WebhookCaller } from './webhook';

/** The JSON value a body parses to. */
const Json = z.json();

/** What an erased handler is called with. */
export interface ErasedCall {
  /** The payload, checked by the schema before the handler runs. */
  readonly input: unknown;
  /** Who sent the delivery. */
  readonly caller: WebhookCaller;
  /** The request itself. */
  readonly request: Request;
}

/** A handler with its payload type erased, as the table holds it. */
export interface Erased {
  /** Does the work for one delivery; the payload type is checked before this runs. */
  readonly handle: (
    call: ErasedCall,
  ) => Response | void | Promise<Response | void>;
}

/** The schema and handler of every event with none of its own. */
export interface Fallback {
  /** The schema the payload is checked against. */
  readonly payload: z.ZodType;
  /** The handler. */
  readonly subscription: Erased;
}

/** A delivery whose handler is known, with its payload checked. */
export interface Found {
  /** The event the delivery names, or null when it names none. */
  readonly event: string | null;
  /** The payload, as the event's schema parsed it, or as JSON when it has no schema. */
  readonly payload: unknown;
  /** The handler the delivery is routed to. */
  readonly handler: Erased;
  /** The request the delivery came in. */
  readonly request: Request;
}

/**
 * Parse a delivery's body as JSON.
 *
 * @param body - the body, as sent
 * @returns the parsed value
 * @throws {Response} a 400 when the body is not JSON
 */
export function jsonOf(body: string): z.output<typeof Json> {
  try {
    return Json.parse(JSON.parse(body));
  } catch {
    throw new Response(null, { status: 400 });
  }
}

/**
 * Find the handler for a verified delivery and check its payload against the
 * schema of that handler's event. The handler is the one for its event, else the
 * fallback; with neither, the delivery is answered 202.
 *
 * @param events - the provider's events and their schemas
 * @param table - the handlers, by event
 * @param fallback - the schema and handler of every event with none of its own
 * @param delivery - the verified delivery
 * @param request - the request it came in
 * @returns what the handler needs
 * @throws {Response} a 202 when nothing handles the delivery, a 400 when the body is not JSON or the payload is refused
 */
export function foundIn(
  events: EventMap,
  table: ReadonlyMap<string, Erased>,
  fallback: Fallback | undefined,
  delivery: Verified,
  request: Request,
): Found {
  const own = delivery.event === null ? undefined : table.get(delivery.event);
  const handler = own ?? fallback?.subscription;
  if (handler === undefined) {
    throw new Response(null, { status: 202 });
  }
  const schema =
    own === undefined ? fallback?.payload : events[delivery.event ?? ''];
  const checked = (schema ?? Json).safeParse(jsonOf(delivery.body));
  if (!checked.success) {
    throw new Response(null, { status: 400 });
  }
  return {
    event: delivery.event,
    payload: checked.data,
    handler,
    request,
  };
}
