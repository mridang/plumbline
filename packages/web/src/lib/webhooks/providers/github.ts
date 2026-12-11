/**
 * @packageDocumentation
 *
 * The GitHub App provider. A delivery is accepted only when it is signed with
 * the app's webhook secret; the event comes from `x-github-event` and the
 * delivery id from `x-github-delivery`. Without a secret, webhooks are not set
 * up here, and every delivery is refused.
 */

import { isGenuine } from './signature';
import type { EventMap, Verified, WebhookProvider } from '../provider';

/** The header that carries the signature. */
const SIGNATURE_HEADER = 'x-hub-signature-256';

/**
 * A GitHub App's deliveries.
 *
 * @typeParam Events - the events and their payload schemas
 * @public
 */
export class GitHubProvider<
  Events extends EventMap,
> implements WebhookProvider<Events> {
  /**
   * Make the provider.
   *
   * @param secret - reads the webhook secret; read for each delivery, so a changed setting applies at once
   * @param events - each event GitHub sends that a handler may take, with its payload schema
   */
  public constructor(
    private readonly secret: () => string | undefined,
    public readonly events: Events,
  ) {}

  /**
   * Check a delivery's signature, and return the event and the body it covers.
   *
   * @param request - the delivery
   * @returns the verified delivery
   */
  public async authenticate(request: Request): Promise<Verified> {
    const secret = this.secret();
    if (!secret) {
      throw new Response(null, { status: 503 });
    }
    const body = await request.clone().text();
    if (
      !(await isGenuine(secret, body, request.headers.get(SIGNATURE_HEADER)))
    ) {
      throw new Response(null, { status: 401 });
    }
    return {
      event: request.headers.get('x-github-event'),
      deliveryId: request.headers.get('x-github-delivery'),
      body,
    };
  }
}
