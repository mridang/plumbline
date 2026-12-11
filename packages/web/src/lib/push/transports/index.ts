/**
 * @packageDocumentation
 *
 * The transport is the one step that talks to the push service: it POSTs the
 * encrypted body, with its headers, to the subscription's endpoint, and reports
 * the status it got back. {@link PushTransport} is the interface, and
 * {@link FetchPushTransport} sends with a `fetch` the caller passes in, so a
 * Worker, Node and a test server can each supply their own.
 *
 * ```ts
 * import { FetchPushTransport } from '@/lib/push';
 *
 * const transport = new FetchPushTransport((input, init) => fetch(input, init));
 * const answer = await transport.post(
 *   subscription.endpoint,
 *   { TTL: '3600', 'Content-Encoding': 'aes128gcm' },
 *   encrypted.body,
 * );
 * // answer.status is the push service's status code.
 * ```
 */

export { FetchPushTransport } from './fetch';
export type { PushTransport, TransportResponse } from './transport';
