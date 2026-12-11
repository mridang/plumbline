/**
 * @packageDocumentation
 *
 * The check that a GitHub delivery was signed with the app's webhook secret: its
 * `x-hub-signature-256` header is `sha256=` and the hex HMAC-SHA256 of the body
 * under the secret. The comparison is made by the platform's own HMAC check,
 * which takes the same time wherever the first difference is.
 */

/** What the signature header's value starts with, before the hex. */
export const SIGNATURE_PREFIX = 'sha256=';

/** The length of an HMAC-SHA256, in bytes. */
const SIGNATURE_BYTES = 32;

/**
 * Whether a signature header is the HMAC-SHA256 of a body under a secret.
 *
 * @param secret - the webhook secret
 * @param body - the delivery's body, as sent
 * @param header - the signature header, or null when there was none
 * @returns whether it is genuine
 */
export async function isGenuine(
  secret: string,
  body: string,
  header: string | null,
): Promise<boolean> {
  if (!header?.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }
  const given = new Uint8Array(
    Buffer.from(header.slice(SIGNATURE_PREFIX.length), 'hex'),
  );
  if (given.length !== SIGNATURE_BYTES) {
    return false;
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify('HMAC', key, given, encoder.encode(body));
}
