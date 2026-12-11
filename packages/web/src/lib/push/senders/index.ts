/**
 * @packageDocumentation
 *
 * Builds and sends one Web Push message to one subscription. {@link WebPushSender}
 * encrypts the payload with the encryptor, signs the VAPID token with the signer,
 * posts the result with the transport and returns a {@link DeliveryResult}. It
 * does not decide what to do with the result; the service above it does.
 *
 * ```ts
 * import {
 *   Aes128GcmEncryptor,
 *   Es256VapidSigner,
 *   FetchPushTransport,
 *   Hkdf,
 *   WebCryptoKeyPairSource,
 *   WebCryptoRandomSource,
 *   WebPushSender,
 * } from '@/lib/push';
 * import { systemClock } from '@/utils/clock';
 *
 * const sender = new WebPushSender({
 *   signer: new Es256VapidSigner(vapid, systemClock),
 *   encryptor: new Aes128GcmEncryptor(
 *     new WebCryptoRandomSource(),
 *     new WebCryptoKeyPairSource(),
 *     new Hkdf(),
 *   ),
 *   transport: new FetchPushTransport((input, init) => fetch(input, init)),
 *   ttlSeconds: 3600,
 * });
 * const result = await sender.send(subscription, { title: 'Hello', body: 'World' });
 * // result.status, and result.gone when the subscription is no longer valid.
 * ```
 *
 * `vapid` is a {@link VapidConfig} and `subscription` a {@link PushSubscriptionRecord}.
 */

export { WebPushSender } from './web';
