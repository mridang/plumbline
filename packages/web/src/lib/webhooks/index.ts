/**
 * @packageDocumentation
 *
 * Webhook endpoints: the route a service such as GitHub POSTs its deliveries to.
 * It is built the same way as the API and the MCP endpoint. A provider does the
 * service-specific part (how it signs a delivery, which header names the event,
 * and the schema of each event's payload), and {@link Webhook} does the rest:
 * it checks the signature, parses the body, picks the handler by event, and
 * answers.
 *
 * ## How it works
 *
 * A provider implements `WebhookProvider`: an `authenticate` that throws if the
 * delivery is not genuine, and an `events` map from each event name to the Zod
 * schema of its payload. {@link GitHubProvider} is the provider for a GitHub App.
 * It takes the webhook secret as a function, so the value is read on each
 * delivery.
 *
 * `new Webhook({ auth: provider })` takes the provider, and `.on(event, { handle })`
 * registers a handler for one event. The handler is called with `{ input, caller }`:
 * `input` is the payload, checked by that event's schema and typed from it, and
 * `caller` is `{ event, deliveryId }`. `.handlers()` returns the `POST` route handler.
 * Registering an event twice, or one the provider does not send, does not compile,
 * and a handler that reads a field its payload does not have does not compile
 * either.
 *
 * Answers: 503 while no secret is set, 401 for a delivery that is not signed with
 * it, 400 for a body that is not JSON or does not match the event's schema, and
 * 202 otherwise. A delivery for an event nothing handles is answered with 202 and
 * ignored, so a provider that sends many events can be pointed at one route.
 *
 * ## Example
 *
 * ```ts
 * import { z } from 'zod';
 * import { GitHubProvider, Webhook } from '@/lib/webhooks';
 *
 * const push = z.object({
 *   ref: z.string(),
 *   repository: z.object({ full_name: z.string() }),
 * });
 *
 * const hook = new Webhook({
 *   auth: new GitHubProvider(() => readSecret(), { push }),
 * })
 *   .on('push', {
 *     handle: async ({ input, caller }) => {
 *       await rescan(input.repository.full_name, input.ref);
 *       console.log(caller.deliveryId);
 *     },
 *   });
 *
 * // app/webhooks/github/route.ts
 * export const { POST } = hook.handlers();
 * ```
 *
 * `readSecret` and `rescan` stand for the app's own code.
 */

export { Webhook } from './webhook';
export type { Subscription, WebhookCaller, WebhookOptions } from './webhook';
export { GitHubProvider } from './providers/github';
export type { EventMap, Verified, WebhookProvider } from './provider';
