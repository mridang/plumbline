/**
 * @packageDocumentation
 *
 * The controller of the endpoint GitHub sends webhook deliveries to. It is
 * built like `ApiController`: each event is registered with `.on({...})`, and
 * the controller does the rest the same way every time. It checks the delivery's
 * signature (`x-hub-signature-256`, an HMAC-SHA256 of the body under the app's
 * webhook secret) before reading anything, parses the JSON, picks the handler by
 * the `x-github-event` header, and answers 202 unless the handler answers
 * something else.
 *
 * ```ts
 * export const hook = new GitHubWebhook<Delivery>({
 *   secret: () => config()?.webhookSecret,
 * })
 *   .on({ event: 'installation', handle: ({ payload }) => reread(payload) })
 *   .on({ event: 'issues', handle: ({ payload }) => follow(payload) })
 *   .on({ handle: ({ payload, event }) => other(event, payload) }); // every other event
 *
 * // app/webhooks/github/route.ts
 * export const { POST } = hook.handlers();
 * ```
 *
 * Answers: 503 while no secret is set, 401 for a delivery that is not signed
 * with it, 400 for a signed body that is not JSON.
 */

import { Controller } from '@/utils/controller';
import type { ControllerOptions, Method } from '@/utils/controller';

/** The header that carries the signature, which starts with {@link SIGNATURE_PREFIX}. */
const SIGNATURE_HEADER = 'x-hub-signature-256';

/** What the signature header's value starts with, before the hex. */
const SIGNATURE_PREFIX = 'sha256=';

/** The length of an HMAC-SHA256, in bytes. */
const SIGNATURE_BYTES = 32;

/** Everything a handler gets about a delivery. */
export interface GitHubWebhookCall<Payload> {
  /** The delivery's JSON body. */
  readonly payload: Payload;
  /** The event, from `x-github-event`. */
  readonly event: string | null;
  /** The delivery's id, from `x-github-delivery`; the same for a retry. */
  readonly deliveryId: string | null;
  /** The request itself. */
  readonly request: Request;
}

/** One handler of the controller. */
interface Hook<Payload> {
  /** The event it handles; absent for every event no other handler names. */
  readonly event?: string;
  /** Does the work; return a `Response` to answer something other than 202. */
  readonly handle: (
    call: GitHubWebhookCall<Payload>,
  ) => Promise<Response | void> | Response | void;
}

/** What a controller is built with. */
interface GitHubWebhookOptions extends ControllerOptions {
  /** The webhook secret of the app; none means webhooks are not set up here. */
  readonly secret: () => string | undefined;
}

/** A delivery, with the handler that will take it. */
interface Delivery<Payload> {
  /**
   *
   */
  readonly call: Omit<GitHubWebhookCall<Payload>, 'payload'>;
  /**
   *
   */
  readonly hook: Hook<Payload> | undefined;
}

/**
 * Whether a signature header is the HMAC-SHA256 of a body under a secret. The
 * comparison is made by the platform's own HMAC check, which takes the same time
 * wherever the first difference is.
 *
 * @param secret - the webhook secret
 * @param body - the delivery's body, as sent
 * @param header - the signature header, or null when there was none
 * @returns whether it is genuine
 */
async function genuine(
  secret: string,
  body: string,
  header: string | null,
): Promise<boolean> {
  if (!header?.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }
  const given = new Uint8Array(
    Buffer.from(header.slice(SIGNATURE_PREFIX.length), 'hex'),
  );
  if (given.length !== SIGNATURE_BYTES) {
    return false;
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify('HMAC', key, given, encoder.encode(body));
}

/**
 * The webhook endpoint of a GitHub App.
 *
 * @public
 */
export class GitHubWebhook<Payload> extends Controller<
  Delivery<Payload>,
  string,
  Payload,
  Response | void
> {
  /** What the controller was built with. */
  readonly #options: GitHubWebhookOptions;
  /** The handlers, by event. */
  #hooks = new Map<string, Hook<Payload>>();
  /** The handler of every event no other names. */
  #fallback: Hook<Payload> | undefined;

  /**
   * Make a controller.
   *
   * @param options - where the secret comes from, and the shared limit
   */
  public constructor(options: GitHubWebhookOptions) {
    super(options);
    this.#options = options;
  }

  /**
   * Register a handler.
   *
   * @param hook - the event and what to do
   * @returns the controller, to chain
   */
  public on(hook: Hook<Payload>): this {
    if (hook.event === undefined) {
      this.#fallback = hook;
    } else {
      this.#hooks = new Map([...this.#hooks, [hook.event, hook]]);
    }
    return this;
  }

  /**
   * Deliveries are POSTs.
   *
   * @returns the methods
   */
  protected override methods(): readonly Method[] {
    return ['POST'];
  }

  /**
   * Pick the handler by the event.
   *
   * @param _method - the method
   * @param request - the request
   * @returns the delivery
   */
  protected override dispatch(
    _method: Method,
    request: Request,
  ): Delivery<Payload> {
    const event = request.headers.get('x-github-event');
    return {
      call: {
        event,
        deliveryId: request.headers.get('x-github-delivery'),
        request,
      },
      hook:
        (event === null ? undefined : this.#hooks.get(event)) ?? this.#fallback,
    };
  }

  /**
   * Check the signature, and give back the body it covers.
   *
   * @param _op - the delivery
   * @param request - the request
   * @returns the body text
   */
  protected override async guard(
    _op: Delivery<Payload>,
    request: Request,
  ): Promise<string> {
    const secret = this.#options.secret();
    if (!secret) {
      throw new Response(null, { status: 503 });
    }
    const body = await request.clone().text();
    if (!(await genuine(secret, body, request.headers.get(SIGNATURE_HEADER)))) {
      throw new Response(null, { status: 401 });
    }
    return body;
  }

  /**
   * Parse the body.
   *
   * @param _op - the delivery
   * @param _request - the request
   * @param body - the body text
   * @returns the payload
   */
  protected override decode(
    _op: Delivery<Payload>,
    _request: Request,
    body: string,
  ): Payload {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the sender's schema is the handlers' contract; the controller only parses JSON
      return JSON.parse(body) as Payload;
    } catch {
      throw new Response(null, { status: 400 });
    }
  }

  /**
   * Run the handler.
   *
   * @param op - the delivery
   * @param payload - the payload
   * @returns what the handler answered, if anything
   */
  protected override async handle(
    op: Delivery<Payload>,
    payload: Payload,
  ): Promise<Response | void> {
    return op.hook?.handle({ ...op.call, payload });
  }

  /**
   * Answer 202 unless the handler answered.
   *
   * @param _op - the delivery
   * @param output - what the handler answered
   * @returns the response
   */
  protected override encode(
    _op: Delivery<Payload>,
    output: Response | void,
  ): Response {
    return output ?? new Response(null, { status: 202 });
  }
}
