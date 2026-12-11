/**
 * @packageDocumentation
 *
 * The signature GitHub puts on a webhook delivery: `sha256=` and the hex
 * HMAC-SHA256 of the body under the webhook secret. Tests sign real bodies with
 * it, so the check under test is run for real.
 */

/**
 * The signature header value for a body.
 *
 * @param secret - the webhook secret
 * @param body - the body, as it will be sent
 * @returns the header value
 */
export async function githubSignature(
  secret: string,
  body: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const bytes = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(body)),
  );
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `sha256=${hex}`;
}
