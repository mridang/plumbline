/**
 * @packageDocumentation
 *
 * What a webhook provider is. A provider knows one service's delivery format:
 * how it signs a delivery, which header names the event and the delivery, and
 * the schema of each event's payload. The `Webhook` controller does the rest the
 * same way for every provider.
 */

import type { z } from 'zod';

import type { Auth } from '@/lib/endpoint';

/**
 * The events a provider sends: each event name, with the schema of its payload.
 *
 * @public
 */
export type EventMap = Readonly<Record<string, z.ZodType>>;

/**
 * A delivery that passed the provider's check: the event and the delivery id it
 * named, and the body exactly as it was sent (the body is what was signed).
 *
 * @public
 */
export interface Verified {
  /** The event name, or null when the delivery did not name one. */
  readonly event: string | null;
  /** The delivery's id; the same for a retry of it, or null when there is none. */
  readonly deliveryId: string | null;
  /** The body, as sent. */
  readonly body: string;
}

/**
 * A provider: an {@link Auth} that checks a delivery, with the events it sends.
 *
 * @typeParam Events - the events and their payload schemas
 * @public
 */
export interface WebhookProvider<
  Events extends EventMap,
> extends Auth<Verified> {
  /** The events this provider sends, with the schema of each payload. */
  readonly events: Events;
}
