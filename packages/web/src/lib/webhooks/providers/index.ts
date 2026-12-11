/**
 * @packageDocumentation
 *
 * The delivery formats of the services a webhook accepts. A `WebhookProvider`
 * knows one service's format: how it signs a delivery, which header names the
 * event and which delivery it is, and the schema of each event's payload.
 * `GitHubProvider` is the provider for GitHub, and `signature` holds the
 * constant-time HMAC check that the providers share.
 *
 * ```ts
 * import { z } from 'zod';
 * import { GitHubProvider, Webhook } from '@/lib/webhooks';
 * import { Model } from '@/lib/core';
 *
 * class PingEvent extends Model({ zen: z.string() }) {}
 *
 * const provider = new GitHubProvider(() => process.env.GITHUB_WEBHOOK_SECRET, {
 *   ping: PingEvent.schema,
 * });
 * const hook = new Webhook({ auth: provider });
 * ```
 */
export { GitHubProvider } from './github';
