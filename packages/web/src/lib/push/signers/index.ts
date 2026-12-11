/**
 * @packageDocumentation
 *
 * Signs the VAPID token that proves to a push service who is sending. The token
 * is an ES256 JWT, signed with the server's private key, and it is sent with the
 * server's public key in the `Authorization` header. {@link VapidSigner} is the
 * interface, and {@link Es256VapidSigner} signs with Web Crypto. The keys come
 * from a {@link VapidConfig}, which the app reads from its secrets.
 *
 * ```ts
 * import { Es256VapidSigner, type VapidConfig } from '@/lib/push';
 * import { systemClock } from '@/utils/clock';
 *
 * const vapid: VapidConfig = {
 *   publicKey: env.VAPID_PUBLIC_KEY,
 *   privateKey: env.VAPID_PRIVATE_KEY,
 *   subject: 'mailto:push@example.com',
 * };
 * const signer = new Es256VapidSigner(vapid, systemClock);
 * const authorization = await signer.authorize('https://push.example');
 * ```
 */

export { Es256VapidSigner } from './es256';
export type { VapidConfig, VapidSigner } from './signer';
