import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { Aes128GcmEncryptor } from '@/lib/push/encryptor/aes128gcm';
import { Es256VapidSigner } from '@/lib/push/signer/es256';
import { FetchPushTransport } from '@/lib/push/transport/fetch';
import { WebCryptoKeyPairSource } from '@/lib/push/random/webcrypto';
import { WebPushSender } from '@/lib/push/sender/web';
import { base64 } from '@/utils/base64';
import { FixedClock } from '@/utils/clock';
import { PushServer } from '../push-server';
import type { PushSubscriptionRecord } from '@/lib/push';
import type { PushPayload } from '@/lib/push/message/payload';

let server: PushServer;
beforeEach(async () => {
  server = await PushServer.start({
    '/gone': 410,
    '/missing': 404,
    '/busy': 503,
  });
});
afterEach(async () => {
  await server.stop();
});

const PAYLOAD: PushPayload = { title: 't', body: 'b', url: '/x' };

/** A browser's subscription at `path` on the server. */
async function subscription(path: string): Promise<PushSubscriptionRecord> {
  const pair = await new WebCryptoKeyPairSource().generate();
  return {
    endpoint: server.url(path),
    p256dh: base64.encodeUrl(
      new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
    ),
    auth: base64.encodeUrl(crypto.getRandomValues(new Uint8Array(16))),
  };
}

/** A sender made of the real pieces, for a fresh VAPID identity. */
async function sender(ttlSeconds?: number): Promise<WebPushSender> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return new WebPushSender({
    signer: new Es256VapidSigner(
      {
        publicKey: base64.encodeUrl(
          new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
        ),
        privateKey: jwk.d ?? '',
        subject: 'mailto:ops@example.test',
      },
      new FixedClock(1_800_000_000_000),
    ),
    encryptor: new Aes128GcmEncryptor(),
    transport: new FetchPushTransport(),
    ttlSeconds,
  });
}

/** A `vapid t=<jwt>, k=<key>` header. */
const VAPID_HEADER = /^vapid t=.+, k=.+$/u;

/**
 * Send the test payload to one path of the push server.
 *
 * @param path - the subscription's path on the server
 * @param ttl - how long the message may wait, in seconds
 * @returns what the sender reports
 */
async function sendTo(path: string, ttl?: number) {
  const web = await sender(ttl);
  const target = await subscription(path);
  return web.send(target, PAYLOAD);
}

describe('WebPushSender.send', () => {
  it('posts an encrypted message with the headers a push service expects', async () => {
    const result = await sendTo('/ok');
    expect(result).toEqual({
      endpoint: server.url('/ok'),
      status: 201,
      gone: false,
    });
    const [seen] = server.received;
    expect(seen?.method).toBe('POST');
    expect(seen?.headers.authorization).toMatch(VAPID_HEADER);
    expect(seen?.headers['content-encoding']).toBe('aes128gcm');
    expect(seen?.headers['content-type']).toBe('application/octet-stream');
    expect(seen?.headers['urgency']).toBe('normal');
    expect(seen?.body.length).toBeGreaterThan(86);
  });

  it('lets a message wait an hour for an offline device, or as long as it was told', async () => {
    await sendTo('/a');
    await sendTo('/b', 60);
    expect(server.received.map((seen) => seen.headers['ttl'])).toEqual([
      '3600',
      '60',
    ]);
  });

  it('names the push service as the token audience', async () => {
    await sendTo('/ok');
    const authorization = String(server.received[0]?.headers.authorization);
    const payload = authorization.split('.', 2)[1] ?? '';
    expect(
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
    ).toMatchObject({ aud: server.origin });
  });

  it.each([
    ['/gone', 410, true],
    ['/missing', 404, true],
    ['/busy', 503, false],
    ['/ok', 201, false],
  ])('classifies %s (%i) as gone: %s', async (path, status, gone) => {
    const result = await sendTo(path);
    expect(result.status).toBe(status);
    expect(result.gone).toBe(gone);
  });
});
