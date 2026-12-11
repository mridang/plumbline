/**
 * @packageDocumentation
 *
 * Web Push, the server side: encrypt one message for one browser, sign the request, send it, and keep the list of browsers up to date. A reader who has never used Web Push should be able to use this package from this comment alone.
 *
 * ## What Web Push is
 *
 * A website can send a short message to a person's browser, even when the site is not open. The message does not go straight from your server to the browser. Three parties take part:
 *
 * - The browser. When the person allows notifications, the page asks the browser to subscribe. The browser answers with a subscription: an endpoint (an address) and two keys.
 * - The push service. The browser's vendor runs it (Google, Mozilla, Apple and others). The endpoint is an address on that service.
 * - Your server. It keeps the subscriptions. To send a message, it POSTs an encrypted body to the endpoint. The push service holds the message and passes it to the browser.
 *
 * Three standards describe this. RFC 8030 is the protocol. RFC 8291 says how to encrypt the message so that only that browser can read it. RFC 8292, called VAPID, says how your server proves who it is, with a signed token and a public key.
 *
 * ## What this package does
 *
 * It does the server side of one send. It encrypts the payload with `aes128gcm`, signs the VAPID token, POSTs the request and reads the answer. It also sends to a whole list of subscriptions, and it removes the ones the push service says are gone.
 *
 * ## Goals and non-goals
 *
 * The goals are these. The code uses only Web Crypto and `fetch`, so it runs in a Cloudflare Worker, in Node and in other runtimes that have both. Each part is a class that receives what it needs through its constructor, so any part can be swapped. Errors caused by bad keys or bad subscriptions are `PushError` subclasses, so a caller can tell them apart.
 *
 * The non-goals are these. The package has no database: your app supplies the subscriptions through `PushSubscriptionStore`. It has no browser code: asking for permission, subscribing and showing a notification belong to the page and its service worker. It has no queue, no retries and no schedule: `broadcast` sends one message after another, and a retry is the caller's job. It does not check the size of a payload (see Payload size below).
 *
 * ## The parts
 *
 * ```
 * your code
 *    |
 *    v
 * WebPush ........................ deliver() to one subscription, broadcast() to all
 *    |          \
 *    |           '--> PushSubscriptionStore (yours): listAll, upsert, remove, markSent
 *    v
 * WebPushSender .................. builds one request and reads the answer
 *    |-- Aes128GcmEncryptor ....... encrypts the payload (RFC 8291)
 *    |       uses Hkdf, a RandomSource and a KeyPairSource
 *    |-- Es256VapidSigner ......... makes the Authorization header from your keys
 *    '-- FetchPushTransport ....... POSTs the request with a fetch you pass in
 *    |
 *    v
 * push service (the browser's vendor) ---> the browser
 * ```
 *
 * `WebPush` is the object your code calls. It drops the subscriptions that are gone and stamps the ones that worked. `WebPushSender` makes one request. `Aes128GcmEncryptor` encrypts the payload for one browser, and uses `Hkdf` to derive its keys. `Es256VapidSigner` signs the VAPID token. `FetchPushTransport` sends the request. `WebCryptoRandomSource` and `WebCryptoKeyPairSource` give random bytes and a new key pair for each message. Both `WebPush` and `Es256VapidSigner` take a `Clock` from `@/utils/clock`; the app passes `systemClock`.
 *
 * ## VAPID keys
 *
 * VAPID keys identify your server to the push service. They are one P-256 key pair.
 *
 * - The public key is 65 bytes: the byte `0x04`, then the 32-byte x and y coordinates of the point. Encode it as base64url. The page gives it to the browser when it subscribes, and each subscription is tied to the public key it was made with.
 * - The private key is the 32-byte `d` value, encoded as base64url. Keep it secret: an environment secret, never in code and never in the browser.
 * - The subject is a contact address for the push service, either a `mailto:` or an `https:` URL.
 *
 * To make a pair, generate an ECDSA P-256 key with `crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])`, export it as JWK, and take the public key as `0x04` followed by the decoded `x` and `y`. Keep the private key as the decoded `d`. Generate the pair once, and store it. Changing it means every browser must subscribe again.
 *
 * ## Subscription fields
 *
 * The page gets these from `pushManager.subscribe()`. Call `toJSON()` on the result to read them.
 *
 * - `endpoint` is the push service's address for this one browser. It is unique to the browser. Requests are POSTed to it. Treat it as a secret: do not log it or put it in a URL path.
 * - `p256dh` is the browser's public key, from `keys.p256dh`. It is 65 bytes, base64url.
 * - `auth` is a secret of 16 random bytes, from `keys.auth`, base64url. The encryption uses it.
 *
 * The library takes these three fields as a `PushSubscriptionRecord`. The `expirationTime` that `toJSON()` also returns is not used.
 *
 * ## What happens on each answer
 *
 * - A 2xx answer means the push service accepted the message. `deliver` calls `store.markSent` with the time from its clock and returns `{ delivered: true, pruned: false }`.
 * - A 404 or 410 answer means the subscription is gone, for example because the person turned notifications off. `deliver` calls `store.remove` and returns `{ delivered: false, pruned: true }`.
 * - Any other answer, such as 400, 401, 413, 429, 500 or 503, changes nothing in the store. `deliver` returns `{ delivered: false, pruned: false }`. The library does not retry. Redirects are not followed, because a redirect would send the message somewhere else, so a 3xx answer also counts as not delivered.
 *
 * `broadcast` returns `{ sent, pruned }`, the number of messages accepted and the number of subscriptions removed.
 *
 * ## Errors
 *
 * `deliver` and `broadcast` reject their promise when something goes wrong. These errors come from this package:
 *
 * - `InvalidSubscriptionError` (a `PushError`): the subscription's `p256dh` or `auth` is not base64url, or `p256dh` is not a point on the P-256 curve. It is thrown before anything is sent.
 * - `InvalidVapidKeyError` (a `PushError`): the VAPID public key is not 65 bytes starting with `0x04`. It is thrown before the request is sent. Constructing the objects checks nothing; the keys are checked on each send.
 *
 * Some other errors come through unchanged, so expect them too. A `SyntaxError` means the VAPID public key is not base64url. A `DataError` means the VAPID private key is not a valid key. A `TypeError` means the endpoint is not an absolute URL. The transport and the store can also throw, for example on a network failure. `broadcast` stops at the first error, and sends nothing to the rest of the subscriptions.
 *
 * ## Payload size
 *
 * The payload is the JSON of a `PushPayload`. The library does not check its size. Push services limit how large a message may be, commonly about 4 KB, so keep payloads small.
 *
 * ## Replacing parts in tests
 *
 * Tests do not need mocks. Pass a different object to a constructor.
 *
 * - The transport: write a small class with a `post` method that records the call and returns a status. Or start a real server on the loopback, as `withPushServer` in `test/lib/push/push-server.ts` does, and use its URLs as endpoints.
 * - The clock: use `new FixedClock(ms)` from `@/utils/clock`, and call `advance(ms)` to move it.
 * - Random bytes and key pairs: write classes that return fixed values, as `test/lib/push/fixed-sources.ts` does. The encrypted output is then known.
 * - The store: any class that implements `PushSubscriptionStore`, such as the in-memory one in the example.
 *
 * ## Example
 *
 * ```ts
 * import {
 *   Aes128GcmEncryptor,
 *   Es256VapidSigner,
 *   FetchPushTransport,
 *   Hkdf,
 *   WebCryptoKeyPairSource,
 *   WebCryptoRandomSource,
 *   WebPush,
 *   WebPushSender,
 * } from '@/lib/push';
 * import type {
 *   PushSubscriptionRecord,
 *   PushSubscriptionStore,
 *   VapidConfig,
 * } from '@/lib/push';
 * import { systemClock } from '@/utils/clock';
 *
 * // A store that keeps subscriptions in a Map. A real app keeps them in its database.
 * class MemoryStore implements PushSubscriptionStore {
 *   private readonly rows = new Map<
 *     string,
 *     { readonly record: PushSubscriptionRecord; readonly savedAt: string; readonly sentAt?: string }
 *   >();
 *
 *   public async listAll(): Promise<readonly PushSubscriptionRecord[]> {
 *     return Array.from(this.rows.values(), (row) => row.record);
 *   }
 *
 *   public async upsert(record: PushSubscriptionRecord, nowIso: string): Promise<void> {
 *     this.rows.set(record.endpoint, { record, savedAt: nowIso });
 *   }
 *
 *   public async remove(endpoint: string): Promise<void> {
 *     this.rows.delete(endpoint);
 *   }
 *
 *   public async markSent(endpoint: string, nowIso: string): Promise<void> {
 *     const row = this.rows.get(endpoint);
 *     if (row !== undefined) {
 *       this.rows.set(endpoint, { ...row, sentAt: nowIso });
 *     }
 *   }
 * }
 *
 * export async function notifyEveryone(env: {
 *   readonly VAPID_PUBLIC_KEY: string;
 *   readonly VAPID_PRIVATE_KEY: string;
 *   readonly VAPID_SUBJECT: string;
 * }) {
 *   // 1. The VAPID identity. Read the keys from secrets, never from code.
 *   const vapid: VapidConfig = {
 *     publicKey: env.VAPID_PUBLIC_KEY,
 *     privateKey: env.VAPID_PRIVATE_KEY,
 *     subject: env.VAPID_SUBJECT,
 *   };
 *
 *   // 2. The store, where the subscriptions are kept.
 *   const store = new MemoryStore();
 *
 *   // 3. The parts that make one request.
 *   const signer = new Es256VapidSigner(vapid, systemClock);
 *   const encryptor = new Aes128GcmEncryptor(
 *     new WebCryptoRandomSource(),
 *     new WebCryptoKeyPairSource(),
 *     new Hkdf(),
 *   );
 *   const transport = new FetchPushTransport((input, init) => fetch(input, init));
 *   const sender = new WebPushSender({ signer, encryptor, transport, ttlSeconds: 3600 });
 *
 *   // 4. The service that sends to the stored subscriptions.
 *   const push = new WebPush({ sender, store, clock: systemClock });
 *
 *   // 5. A subscription the page sent. Map subscription.toJSON() to the three fields.
 *   const subscription: PushSubscriptionRecord = {
 *     endpoint: 'https://push.example/send/abc',
 *     p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
 *     auth: 'BTBZMqHH6r4Tts7J_aSIgg',
 *   };
 *   await store.upsert(subscription, systemClock.nowIso());
 *
 *   // 6. Send to one browser, then to every stored browser.
 *   const one = await push.deliver(subscription, { title: 'Hello', body: 'World', url: '/' });
 *   const all = await push.broadcast({ title: 'Build finished', body: 'All checks passed' });
 *   return { one, all };
 * }
 * ```
 */
export { Aes128GcmEncryptor } from './encryptors/aes128gcm';
export { Hkdf } from './encryptors/hkdf';
export { Es256VapidSigner } from './signers/es256';
export { FetchPushTransport } from './transports/fetch';
export {
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
} from './sources/webcrypto';
export { WebPushSender } from './senders/web';
export { WebPush } from './services/web';
export { SubscriptionIds } from './subscriptions/ids';
export {
  InvalidSubscriptionError,
  InvalidVapidKeyError,
  PushError,
} from './errors';
export type { PushPayload } from './messages/payload';
export type { PushSubscriptionRecord } from './subscriptions/record';
export type { PushSubscriptionStore } from './subscriptions/store';
export type { PushTransport } from './transports/transport';
export type { VapidConfig } from './signers/signer';
