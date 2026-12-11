/**
 * @packageDocumentation
 *
 * Webhook endpoints: a route that a service POSTs its deliveries to. A
 * {@link WebhookProvider} knows one service's delivery format (how it signs a
 * delivery, which header names the event, and the schema of each event's
 * payload), and a {@link Webhook} built with it routes each verified delivery to
 * the handler of its event.
 *
 * ```ts
 * import { z } from 'zod';
 * import { GitHubProvider, Webhook } from '@/lib/webhooks';
 * import { Model } from '@/lib/core';
 *
 * class IssueEvent extends Model({ action: z.string() }) {}
 *
 * const hook = new Webhook({
 *   auth: new GitHubProvider(() => secret(), { issues: IssueEvent.schema }),
 * })
 *   .on('issues', { handle: ({ input, caller }) => follow(caller.deliveryId, input.action) })
 *   .otherwise(z.unknown(), { handle: ({ caller }) => other(caller.event) });
 *
 * // app/webhooks/github/route.ts
 * export const { POST } = hook.handlers();
 * ```
 *
 * A delivery with a bad signature is refused before anything is read (401, or 503
 * while no secret is set), a body that is not JSON is a 400, and a handler may
 * answer with a `Response` of its own.
 */

export { Webhook } from './webhook';
export type { WebhookCall, WebhookCaller } from './call';
export type { Subscription, WebhookRoutes } from './webhook';
export { GitHubProvider } from './providers';
export type { EventMap, Verified, WebhookProvider } from './provider';
