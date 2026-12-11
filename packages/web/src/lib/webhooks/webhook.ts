/**
 * @packageDocumentation
 *
 * A webhook endpoint: one route that a service POSTs its deliveries to. Each
 * event is registered with `.on(event, { handle })`, and the input of that
 * event's handler is typed by the schema the provider gives for it. A delivery
 * whose signature is wrong is refused before anything is read; a delivery for
 * an event nothing handles is accepted and ignored.
 */

import { Pipeline } from '@/lib/endpoint';
import { foundIn } from './delivery';
import type { z } from 'zod';
import type { Handle, RouteHandler } from '@/lib/endpoint';
import type { Erased, Found } from './delivery';
import type { EventMap, Verified, WebhookProvider } from './provider';

/**
 * Who sent a delivery, as a handler is told: the event it names and its id.
 *
 * @public
 */
export interface WebhookCaller {
  /** The event, as the provider names it. */
  readonly event: string;
  /** The delivery's id; the same for a retry of it. */
  readonly deliveryId: string | null;
}

/**
 * The handler of one event.
 *
 * @typeParam Schema - the schema of the event's payload
 * @public
 */
export interface Subscription<Schema extends z.ZodType> {
  /** Does the work for one delivery of this event. */
  readonly handle: Handle<z.output<Schema>, WebhookCaller, void>;
}

/**
 * What a webhook is built with.
 *
 * @typeParam Events - the events and their payload schemas
 * @public
 */
export interface WebhookOptions<Events extends EventMap> {
  /** The provider: checks each delivery and knows the events. */
  readonly auth: WebhookProvider<Events>;
}

/** The one route handler a webhook exposes: the POST a provider delivers to. */
export interface WebhookRoutes {
  /** Where deliveries are POSTed. */
  readonly POST: RouteHandler;
}

/**
 * A webhook endpoint, built with its provider. Register each event with `.on`
 * and export `.handlers()` from the route file.
 *
 * @typeParam Events - the events and their payload schemas
 * @typeParam Routes - the events handled so far (a type, not a value)
 * @public
 */
export class Webhook<Events extends EventMap, Routes extends object = object> {
  /**
   * Make a webhook with no handlers yet.
   *
   * @param options - the provider
   * @param table - the handlers registered so far
   */
  public constructor(
    private readonly options: WebhookOptions<Events>,
    private readonly table: ReadonlyMap<string, Erased> = new Map(),
  ) {}

  /**
   * Handle one event. Returns a new webhook; the one called is not changed.
   *
   * @param event - the event, which must be one the provider sends and not handled already
   * @param subscription - the handler
   * @returns the webhook with the event handled
   */
  public on<K extends keyof Events & string>(
    event: Exclude<K, keyof Routes>,
    subscription: Subscription<Events[K]>,
  ): Webhook<Events, Routes & Record<K, Subscription<Events[K]>>> {
    return new Webhook(
      this.options,
      new Map([
        ...this.table,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the payload type is erased here; the delivery was checked against this event's own schema before the handler runs
        [event, subscription as unknown as Erased],
      ]),
    );
  }

  /**
   * The route handler: the one POST that a provider delivers to.
   *
   * @returns the handler
   */
  public handlers(): WebhookRoutes {
    const pipeline = new Pipeline<Verified, Found, void>(
      {
        authenticate: async (request, params) =>
          this.options.auth.authenticate(request, params),
        read: (_request, _route, delivery) =>
          foundIn(this.options.auth.events, this.table, delivery),
        handle: async ({ input, caller }) =>
          input.subscription.handle({
            input: input.payload,
            caller: { event: input.event, deliveryId: caller.deliveryId },
          }),
        write: () => new Response(null, { status: 202 }),
      },
      () => new Response(null, { status: 500 }),
    );
    const handlePost: RouteHandler = async (request, route) =>
      pipeline.run(request, route);
    return { POST: handlePost };
  }
}
