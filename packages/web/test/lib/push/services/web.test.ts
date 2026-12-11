import { describe, expect, it } from '@jest/globals';

import { Aes128GcmEncryptor } from '@/lib/push/encryptors/aes128gcm';
import { Hkdf } from '@/lib/push/encryptors/hkdf';
import { Es256VapidSigner } from '@/lib/push/signers/es256';
import { WebPushSender } from '@/lib/push/senders/web';
import { WebPush } from '@/lib/push/services/web';
import {
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
} from '@/lib/push/sources/webcrypto';
import { FetchPushTransport } from '@/lib/push/transports/fetch';
import { base64 } from '@/utils/base64';
import { FixedClock } from '@/utils/clock';
import { withPushServer } from '../push-server';
import type { PushServer } from '../push-server';
import type { PushSubscriptionRecord, PushSubscriptionStore } from '@/lib/push';
import type { DeliveryResult } from '@/lib/push/messages/delivery';
import type { PushPayload } from '@/lib/push/messages/payload';
import type { PushSender } from '@/lib/push/senders/sender';

const PAYLOAD: PushPayload = { title: 't', body: 'b' };
const NOW = Date.parse('2026-11-05T12:00:00.000Z');

/**
 * A subscription record for `endpoint`.
 *
 * @param endpoint - the push service's address
 * @returns the record
 */
function record(endpoint: string): PushSubscriptionRecord {
  return { endpoint, p256dh: 'p', auth: 'a' };
}

/**
 * A store that keeps its subscriptions in memory and remembers what was done to them.
 */
class MemoryStore implements PushSubscriptionStore {
  public readonly removed: string[] = [];
  public readonly marked: [string, string][] = [];

  /**
   * Make a store over `records`.
   *
   * @param records - the subscriptions it starts with
   */
  public constructor(private readonly records: PushSubscriptionRecord[]) {}

  public async listAll(): Promise<readonly PushSubscriptionRecord[]> {
    return this.records.filter((r) => !this.removed.includes(r.endpoint));
  }

  public async upsert(): Promise<void> {}

  public async remove(endpoint: string): Promise<void> {
    this.removed.push(endpoint);
  }

  public async markSent(endpoint: string, nowIso: string): Promise<void> {
    this.marked.push([endpoint, nowIso]);
  }
}

/**
 * A sender that answers each endpoint with a fixed HTTP status.
 */
class StatusSender implements PushSender {
  /**
   * Make a sender.
   *
   * @param statuses - the status each endpoint answers with, 201 when not listed
   */
  public constructor(
    private readonly statuses: Readonly<Record<string, number>>,
  ) {}

  public async send(
    subscription: PushSubscriptionRecord,
  ): Promise<DeliveryResult> {
    const status = this.statuses[subscription.endpoint] ?? 201;
    return {
      endpoint: subscription.endpoint,
      status,
      gone: status === 404 || status === 410,
    };
  }
}

/**
 * A `WebPush` over the fixed statuses, the store and a clock that stands still.
 *
 * @param store - the subscriptions
 * @param statuses - the status each endpoint answers with
 * @returns the service
 */
function webPush(
  store: MemoryStore,
  statuses: Readonly<Record<string, number>>,
) {
  return new WebPush({
    sender: new StatusSender(statuses),
    store,
    clock: new FixedClock(NOW),
  });
}

describe('WebPush.deliver', () => {
  it('stamps a subscription that the push service accepted, with the time it was told', async () => {
    const store = new MemoryStore([record('https://push.test/a')]);
    const outcome = await webPush(store, {
      'https://push.test/a': 201,
    }).deliver(record('https://push.test/a'), PAYLOAD);
    expect(outcome).toEqual({ delivered: true, pruned: false });
    expect(store.marked).toEqual([
      ['https://push.test/a', '2026-11-05T12:00:00.000Z'],
    ]);
    expect(store.removed).toEqual([]);
  });

  it('drops a subscription the push service reports as gone', async () => {
    const store = new MemoryStore([record('https://push.test/gone')]);
    const outcome = await webPush(store, {
      'https://push.test/gone': 410,
    }).deliver(record('https://push.test/gone'), PAYLOAD);
    expect(outcome).toEqual({ delivered: false, pruned: true });
    expect(store.removed).toEqual(['https://push.test/gone']);
    expect(store.marked).toEqual([]);
  });

  it('neither stamps nor drops on a retryable failure', async () => {
    const store = new MemoryStore([record('https://push.test/503')]);
    const outcome = await webPush(store, {
      'https://push.test/503': 503,
    }).deliver(record('https://push.test/503'), PAYLOAD);
    expect(outcome).toEqual({ delivered: false, pruned: false });
    expect(store.removed).toEqual([]);
    expect(store.marked).toEqual([]);
  });
});

describe('WebPush.broadcast', () => {
  it('tallies the sent and the pruned across every stored subscription', async () => {
    const store = new MemoryStore([
      record('https://push.test/ok'),
      record('https://push.test/gone'),
      record('https://push.test/err'),
    ]);
    const result = await webPush(store, {
      'https://push.test/ok': 201,
      'https://push.test/gone': 404,
      'https://push.test/err': 500,
    }).broadcast(PAYLOAD);
    expect(result).toEqual({ sent: 1, pruned: 1 });
    expect(store.marked.map(([endpoint]) => endpoint)).toEqual([
      'https://push.test/ok',
    ]);
    expect(store.removed).toEqual(['https://push.test/gone']);
  });

  it('sends nothing when nobody is subscribed', async () => {
    expect(await webPush(new MemoryStore([]), {}).broadcast(PAYLOAD)).toEqual({
      sent: 0,
      pruned: 0,
    });
  });
});

describe('WebPush with the standard pieces', () => {
  /**
   * A browser's subscription at `path` on the server.
   *
   * @param server - the push service
   * @param path - the subscription's path on the server
   * @returns the subscription
   */
  async function subscriptionAt(
    server: PushServer,
    path: string,
  ): Promise<PushSubscriptionRecord> {
    const pair = await new WebCryptoKeyPairSource().generate();
    return {
      endpoint: server.url(path),
      p256dh: base64.encodeUrl(
        new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
      ),
      auth: base64.encodeUrl(crypto.getRandomValues(new Uint8Array(16))),
    };
  }

  it('sends to a real push service end to end', async () => {
    await withPushServer({ '/gone': 410 }, async (server) => {
      const vapidPair = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify'],
      );
      const jwk = await crypto.subtle.exportKey('jwk', vapidPair.privateKey);
      const live = await subscriptionAt(server, '/live');
      const gone = await subscriptionAt(server, '/gone');
      const store = new MemoryStore([live, gone]);
      const service = new WebPush({
        sender: new WebPushSender({
          signer: new Es256VapidSigner(
            {
              publicKey: base64.encodeUrl(
                new Uint8Array(
                  await crypto.subtle.exportKey('raw', vapidPair.publicKey),
                ),
              ),
              privateKey: jwk.d ?? '',
              subject: 'mailto:ops@example.test',
            },
            new FixedClock(NOW),
          ),
          encryptor: new Aes128GcmEncryptor(
            new WebCryptoRandomSource(),
            new WebCryptoKeyPairSource(),
            new Hkdf(),
          ),
          transport: new FetchPushTransport(fetch),
        }),
        store,
        clock: new FixedClock(NOW),
      });
      expect(await service.broadcast(PAYLOAD)).toEqual({ sent: 1, pruned: 1 });
      expect(server.received.map((seen) => seen.path)).toEqual([
        '/live',
        '/gone',
      ]);
      expect(store.marked).toEqual([
        [live.endpoint, '2026-11-05T12:00:00.000Z'],
      ]);
      expect(store.removed).toEqual([gone.endpoint]);
    });
  });
});
