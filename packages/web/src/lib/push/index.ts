/**
 * @packageDocumentation
 *
 * The Web Push library, self-contained and made of classes behind interfaces. Build one WebPush (usually with WebPush.forVapid) and inject it where a notification is sent; everything it is made of (the Aes128GcmEncryptor, the Es256VapidSigner, the FetchPushTransport, the WebPushSender) is a class of its own that can be swapped or used alone. It is pure Web Crypto, so it runs unchanged in a Cloudflare Worker, and it imports nothing from any other part of the app's lib.
 */
export { WebPush } from './service/web';
export { SubscriptionIds } from './subscription/ids';
export type { PushSubscriptionRecord } from './subscription/record';
export type { PushSubscriptionStore } from './subscription/store';
export type { PushTransport } from './transport/transport';
