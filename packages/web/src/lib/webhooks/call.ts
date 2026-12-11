/**
 * Who sent a delivery, as a handler is told: the event it names and its id.
 *
 * @public
 */
export interface WebhookCaller {
  /** The event, as the provider names it; null when the delivery named none. */
  readonly event: string | null;
  /** The delivery's id; the same for a retry of it. */
  readonly deliveryId: string | null;
}

/**
 * What a handler is called with: the checked payload, who sent the delivery, and
 * the request itself (for what the rest cannot say, such as the origin it came to).
 *
 * @typeParam Payload - the payload
 * @public
 */
export interface WebhookCall<Payload> {
  /** The payload, checked by the event's schema. */
  readonly input: Payload;
  /** Who sent the delivery. */
  readonly caller: WebhookCaller;
  /** The request itself. */
  readonly request: Request;
}
