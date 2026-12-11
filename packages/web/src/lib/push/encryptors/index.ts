/**
 * @packageDocumentation
 *
 * Encrypts one push message for one browser (RFC 8291, `aes128gcm`). The parts:
 *
 * - {@link Aes128GcmEncryptor} takes the browser's public key and auth secret from
 *   its subscription, makes a fresh server key pair for the message, and returns
 *   the body to POST, with the header that starts it.
 * - {@link Hkdf} is the HMAC-based key derivation both steps of the encryption use.
 * - `header.ts` writes the RFC 8188 header that starts the body.
 *
 * The random salt and the key pair come from the sources in `sources/`, so a test
 * can pass fixed values.
 *
 * ```ts
 * import {
 *   Aes128GcmEncryptor,
 *   Hkdf,
 *   WebCryptoKeyPairSource,
 *   WebCryptoRandomSource,
 * } from '@/lib/push';
 *
 * const encryptor = new Aes128GcmEncryptor(
 *   new WebCryptoRandomSource(),
 *   new WebCryptoKeyPairSource(),
 *   new Hkdf(),
 * );
 * const sealed = await encryptor.encrypt({
 *   plaintext: new TextEncoder().encode('{"title":"Hello"}'),
 *   subscriberPublicKey: subscription.p256dh,
 *   subscriberAuth: subscription.auth,
 * });
 * // sealed.body is what to POST with `Content-Encoding: aes128gcm`.
 * ```
 */

export { Aes128GcmEncryptor } from './aes128gcm';
export { Hkdf } from './hkdf';
