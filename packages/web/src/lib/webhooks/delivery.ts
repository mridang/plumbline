/**
 * @packageDocumentation
 *
 * What a webhook does with one verified delivery before the handler runs: find
 * the handler for its event, parse the body and check the payload against the
 * event's schema. A delivery for an event nothing handles is answered 202 and
 * ignored; a body that is not JSON, or a payload the schema refuses, is a 400.
 */

import { z } from 'zod';

import type { Handle } from '@/lib/endpoint';

import type { EventMap, Verified } from './provider';
import type { WebhookCaller } from './webhook';

/** The JSON value a body parses to. */
const Json = z.json();

/** A handler with its payload type erased, as the table holds it. */
export interface Erased {
  /** Does the work for one delivery; the payload type is checked before this runs. */
  readonly handle: Handle<unknown, WebhookCaller, void>;
}

/** A delivery whose event has a handler, with its payload checked. */
export interface Found {
  /** The event the delivery names. */
  readonly event: string;
  /** The payload, as the event's schema parsed it. */
  readonly payload: unknown;
  /** The handler the event is routed to. */
  readonly subscription: Erased;
}

/**
 * Parse a delivery's body as JSON.
 *
 * @param body - the body, as sent
 * @returns the parsed value
 */
export function jsonOf(body: string): z.output<typeof Json> {
  try {
    return Json.parse(JSON.parse(body));
  } catch {
    throw new Response(null, { status: 400 });
  }
}

/**
 * Find the handler for a verified delivery and check its payload. An event with
 * no handler is ignored (202); a payload the schema refuses is a 400.
 *
 * @param events - the provider's events and their schemas
 * @param table - the handlers, by event
 * @param delivery - the verified delivery
 * @returns what the handler needs
 */
export function foundIn(
  events: EventMap,
  table: ReadonlyMap<string, Erased>,
  delivery: Verified,
): Found {
  const event = delivery.event;
  const schema = event === null ? undefined : events[event];
  const subscription = event === null ? undefined : table.get(event);
  if (event === null || schema === undefined || subscription === undefined) {
    throw new Response(null, { status: 202 });
  }
  const checked = schema.safeParse(jsonOf(delivery.body));
  if (!checked.success) {
    throw new Response(null, { status: 400 });
  }
  return { event, payload: checked.data, subscription };
}
