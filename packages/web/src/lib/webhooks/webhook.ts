/**
 * @packageDocumentation
 *
 * A webhook endpoint: one route that a service POSTs its deliveries to. Each
 * event is registered with `.on(event, { handle })`, and the payload of that
 * event's handler is typed by the schema the provider gives for it. Every event
 * with no handler of its own goes to the handler given by `.otherwise(...)`, if
 * there is one. A delivery whose signature is wrong is refused before anything is
 * read, and a body that is not JSON is a 400. With no handler for its event (and
 * no `otherwise`) a delivery is accepted and ignored with 202. A handler may answer
 * with its own `Response`, which is sent as it is.
 */

import { Pipeline } from '@/lib/endpoint';
import { foundIn } from './delivery';
import type { z } from 'zod';
import type { RouteHandler } from '@/lib/endpoint';
import type { Erased, Fallback, Found } from './delivery';
import type { EventMap, Verified, WebhookProvider } from './provider';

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

/**
 * The handler of one event. It answers nothing (202), or a `Response` to send
 * instead.
 *
 * @typeParam Schema - the schema of the event's payload
 * @public
 */
export interface Subscription<Schema extends z.ZodType> {
  /** Does the work for one delivery of this event. */
  readonly handle: (
    call: WebhookCall<z.output<Schema>>,
  ) => Response | void | Promise<Response | void>;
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
 * A webhook endpoint, built with its provider. Register each event with `.on`,
 * optionally the catch-all with `.otherwise`, and export `.handlers()` from the
 * route file.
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
   * @param fallback - the schema and handler of every event with none of its own
   */
  public constructor(
    private readonly options: WebhookOptions<Events>,
    private readonly table: ReadonlyMap<string, Erased> = new Map(),
    private readonly fallback?: Fallback,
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
      this.fallback,
    );
  }

  /**
   * Handle every event that has no handler of its own. Returns a new webhook.
   *
   * @typeParam Schema - the schema of the payload of every such event
   * @param payload - the schema each such delivery's JSON body is checked against
   * @param subscription - the handler
   * @returns the webhook with the fallback set
   */
  public otherwise<Schema extends z.ZodType>(
    payload: Schema,
    subscription: Subscription<Schema>,
  ): Webhook<Events, Routes> {
    return new Webhook(this.options, this.table, {
      payload,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the payload type is erased here; the delivery is checked against this schema before the handler runs
      subscription: subscription as unknown as Erased,
    });
  }

  /**
   * The route handler: the one POST that a provider delivers to.
   *
   * @returns the handler
   */
  public handlers(): WebhookRoutes {
    const pipeline = new Pipeline<Verified, Found, Response | void>(
      {
        authenticate: async (request, params) =>
          this.options.auth.authenticate(request, params),
        read: (request, _params, delivery) =>
          foundIn(
            this.options.auth.events,
            this.table,
            this.fallback,
            delivery,
            request,
          ),
        handle: async ({ input, caller }) =>
          input.handler.handle({
            input: input.payload,
            caller: { event: input.event, deliveryId: caller.deliveryId },
            request: input.request,
          }),
        write: (answer) =>
          answer instanceof Response
            ? answer
            : new Response(null, { status: 202 }),
      },
      () => new Response(null, { status: 500 }),
    );
    const handlePost: RouteHandler = async (request, route) =>
      pipeline.run(request, route);
    return { POST: handlePost };
  }
}
