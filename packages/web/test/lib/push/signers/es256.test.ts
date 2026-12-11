import { describe, expect, it } from '@jest/globals';

import { Es256VapidSigner } from '@/lib/push/signers/es256';
import { InvalidVapidKeyError } from '@/lib/push/errors';
import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';
import { FixedClock } from '@/utils/clock';

const NOW_SECONDS = 1_800_000_000;

/** A VAPID identity: a fresh application server key pair and a contact. */
async function identity() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const raw = new Uint8Array(
    await crypto.subtle.exportKey('raw', pair.publicKey),
  );
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    pair,
    config: {
      publicKey: base64.encodeUrl(raw),
      privateKey: jwk.d ?? '',
      subject: 'mailto:ops@example.test',
    },
  };
}

/** The parts of a `vapid t=<jwt>, k=<key>` value. */
const VAPID_PARTS = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/u;

/** The three parts of a `vapid t=<jwt>, k=<key>` value. */
function parts(authorization: string) {
  const match = VAPID_PARTS.exec(authorization);
  if (!match) {
    throw new Error(`not a vapid header: ${authorization}`);
  }
  const [, header = '', payload = '', signature = '', key = ''] = match;
  return { header, payload, signature, key };
}

/** The fields of a token's header and claims that the tests read. */
interface TokenPart {
  readonly typ?: string;
  readonly alg?: string;
  readonly aud?: string;
  readonly sub?: string;
  readonly exp?: number;
}

/**
 * Text of a base64url part, parsed as JSON. The result is compared with `toEqual` or `toMatchObject`, which check the shape the signer wrote.
 *
 * @param part - the base64url part
 * @returns the parsed JSON
 */
const jsonOf = (part: string): TokenPart => {
  const parsed: unknown = JSON.parse(
    new TextDecoder().decode(base64.decodeUrl(part)),
  );
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(`not a JSON object: ${part}`);
  }
  return parsed;
};

describe('Es256VapidSigner.authorize', () => {
  it('says who sent it, to whom, and when the token runs out', async () => {
    const { config } = await identity();
    const signer = new Es256VapidSigner(
      config,
      new FixedClock(NOW_SECONDS * 1000),
    );
    const { header, payload, key } = parts(
      await signer.authorize('https://push.example'),
    );
    expect(jsonOf(header)).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(jsonOf(payload)).toEqual({
      aud: 'https://push.example',
      sub: 'mailto:ops@example.test',
      exp: NOW_SECONDS + 12 * 3600,
    });
    expect(key).toBe(config.publicKey);
  });

  it('signs so that the application server key verifies it', async () => {
    const { config, pair } = await identity();
    const signer = new Es256VapidSigner(
      config,
      new FixedClock(NOW_SECONDS * 1000),
    );
    const { header, payload, signature } = parts(
      await signer.authorize('https://push.example'),
    );
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.publicKey,
        buffers.source(base64.decodeUrl(signature)),
        buffers.source(new TextEncoder().encode(`${header}.${payload}`)),
      ),
    ).toBe(true);
  });

  it('counts the expiry from the clock it was given', async () => {
    const { config } = await identity();
    const clock = new FixedClock(NOW_SECONDS * 1000);
    const signer = new Es256VapidSigner(config, clock);
    clock.advance(3600 * 1000);
    expect(
      jsonOf(parts(await signer.authorize('https://p.test')).payload),
    ).toMatchObject({
      exp: NOW_SECONDS + 3600 + 12 * 3600,
    });
  });

  it('refuses a public key that is not an uncompressed P-256 point', async () => {
    const { config } = await identity();
    const signer = new Es256VapidSigner(
      { ...config, publicKey: base64.encodeUrl(Uint8Array.of(4, 1, 2)) },
      new FixedClock(0),
    );
    await expect(signer.authorize('https://p.test')).rejects.toThrow(
      InvalidVapidKeyError,
    );
  });
});
