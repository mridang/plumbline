import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';
import { Broadcaster } from '@/domain/modules/streams';
import { DurableObjectChannel } from '@/lib/cloudflare';
import { ChangeNarrator, LiveService } from '@/domain/modules/live/service';
import {
  Aes128GcmEncryptor,
  Es256VapidSigner,
  Hkdf,
  WebCryptoKeyPairSource,
  WebCryptoRandomSource,
  WebPush,
  WebPushSender,
} from '@/lib/push';
import { systemClock } from '@/utils/clock';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { double } from '../../../helpers/double';
import { captureLogs } from '../../../helpers/logs';
import { graphOf } from '../../../helpers/graph';
import type { HubNamespace } from '@/domain/modules/streams';
import type { PushTransport } from '@/lib/push';

captureLogs();

/** A real P-256 key pair as a browser would give: the public key and a random auth secret. */
async function keys() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const raw = Buffer.from(
    await crypto.subtle.exportKey('raw', pair.publicKey),
  ).toString('base64url');
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return {
    publicKey: raw,
    privateKey: String(jwk.d),
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
      'base64url',
    ),
  };
}

/** A hub namespace that records which people it was told about. */
function hubs(fail = false) {
  const told: string[] = [];
  return {
    told,
    namespace: double<HubNamespace>({
      idFromName: (name: string) => name,
      get: (name: string) => ({
        notify: async () => {
          if (fail) {
            throw new Error('hub down');
          }
          told.push(name);
        },
      }),
    }),
  };
}

/** A push service that answers `status`, or is unreachable, and notes every address it was asked at. */
function pushService(status: number | 'offline' = 201) {
  const posted: string[] = [];
  const transport: PushTransport = {
    async post(url) {
      posted.push(url);
      if (status === 'offline') {
        throw new Error('offline');
      }
      return { status };
    },
  };
  return { posted, transport };
}

async function setup(withPush = true, push = pushService()) {
  const { d1, raw } = sqliteD1(...APP_MIGRATIONS);
  const db = createDatabase(d1);
  await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/site');
  const vapid = await keys();
  const device = await keys();
  const store = graphOf(db).push.repository;
  await store.upsert(
    {
      endpoint: 'https://push.test/device',
      user_id: 1,
      p256dh: device.publicKey,
      auth: device.auth,
    },
    'now',
  );
  const notifier = withPush
    ? new WebPush({
        sender: new WebPushSender({
          signer: new Es256VapidSigner(
            {
              publicKey: vapid.publicKey,
              privateKey: vapid.privateKey,
              subject: 'mailto:a@b.test',
            },
            systemClock,
          ),
          encryptor: new Aes128GcmEncryptor(
            new WebCryptoRandomSource(),
            new WebCryptoKeyPairSource(),
            new Hkdf(),
          ),
          transport: push.transport,
        }),
        store,
        clock: systemClock,
      })
    : null;
  const live = (namespace: HubNamespace | null = null) =>
    new LiveService(
      db,
      graphOf(db).domains.repository,
      store,
      graphOf(db).access,
      namespace
        ? new Broadcaster(
            new DurableObjectChannel(
              namespace,
              (userId: string) => userId,
              async (hub, userId) => {
                await hub.notify(userId);
              },
            ),
          )
        : null,
      notifier,
    );
  return { db, raw, store, live };
}

const site = { host: 'a.test', repo: 'acme/site' };
const found = (errors: number, warnings = 0) => ({
  errors,
  warnings,
  hints: 0,
});

describe('LiveService, for everyone who can see the repository', () => {
  it('tells the person it belongs to and each person who can see its repository, and no one else', async () => {
    const { db, raw, live } = await setup();
    await graphOf(db).access.replaceAccess(2, ['acme/site']);
    await graphOf(db).access.replaceAccess(3, ['acme/other']);
    const hub = hubs();
    await live(hub.namespace).started(1, site, 'now');
    expect(hub.told.toSorted((a, b) => Number(a > b) - Number(a < b))).toEqual([
      '1',
      '2',
    ]);
    const users = raw
      .prepare('SELECT DISTINCT user_id FROM live_events ORDER BY user_id')
      .all()
      .map((row) => row['user_id']);
    expect(users).toEqual([1, 2]);
  });

  it('sends the push to their subscriptions too', async () => {
    const push = pushService();
    const { db, store, live } = await setup(true, push);
    await graphOf(db).access.replaceAccess(2, ['acme/site']);
    const device = await keys();
    await store.upsert(
      {
        endpoint: 'https://push.test/member',
        user_id: 2,
        p256dh: device.publicKey,
        auth: device.auth,
      },
      'now',
    );
    await live().finished(1, site, {
      before: found(0),
      after: found(3),
      at: 'now',
    });
    expect(
      push.posted.toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['https://push.test/device', 'https://push.test/member']);
  });
});

describe('a check that broke on our side', () => {
  it('stops showing the site as running and sends no push and no event', async () => {
    const push = pushService();
    const { raw, live } = await setup(true, push);
    await live().started(1, site, 'then');
    await live().finished(1, site, {
      before: null,
      after: null,
      at: 'now',
      failed: true,
    });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Record<string, unknown>, which the values it was built from or the checks around it establish
    const row = raw
      .prepare('select checking_since, reachable from domains where host = ?')
      .get(site.host) as Record<string, unknown>;
    expect(row['checking_since']).toBeNull();
    expect(row['reachable']).not.toBe(0);
    expect(push.posted).toEqual([]);
  });
});

describe('LiveService', () => {
  it('marks the site as running, records the event and wakes the hub', async () => {
    const { db, raw, live } = await setup();
    const hub = hubs();
    await live(hub.namespace).started(1, site, '2026-01-01T00:00:00.000Z');
    expect(hub.told).toEqual(['1']);
    expect(
      raw
        .prepare('SELECT payload FROM live_events')
        .all()
        .map((r) => r['payload']),
    ).toEqual([
      '{"type":"started","host":"a.test","repo":"acme/site","at":"2026-01-01T00:00:00.000Z"}',
    ]);
    const running = await graphOf(db).siteOverview.of(
      1,
      Date.parse('2026-01-01T00:01:00.000Z'),
    );
    expect(running[0]?.sites[0]?.state).toBe('running');
  });

  it('stores what a check found and tells subscribers when it matters', async () => {
    const push = pushService();
    const { db, live } = await setup(true, push);
    await live().finished(1, site, {
      before: found(0),
      after: found(3, 1),
      at: 'now',
    });
    const overview = await graphOf(db).siteOverview.of(1);
    expect(overview[0]?.sites[0]).toMatchObject({
      state: 'failing',
      errors: 3,
      warnings: 1,
    });
    expect(push.posted).toEqual(['https://push.test/device']);
  });

  it('sends nothing when the number of problems did not change', async () => {
    const push = pushService();
    const { live } = await setup(true, push);
    await live().finished(1, site, {
      before: found(2),
      after: found(2),
      at: 'now',
    });
    expect(push.posted).toEqual([]);
  });

  it('sends nothing when the Worker has no VAPID keys, and still records the check', async () => {
    const push = pushService();
    const { db, live } = await setup(false, push);
    await live().finished(1, site, {
      before: found(0),
      after: found(4),
      at: 'now',
    });
    expect(push.posted).toEqual([]);
    const overview = await graphOf(db).siteOverview.of(1);
    expect(overview[0]?.sites[0]?.state).toBe('failing');
  });

  it('records a site that did not answer', async () => {
    const { db, live } = await setup();
    await live().finished(1, site, {
      before: found(0),
      after: null,
      at: 'now',
    });
    const overview = await graphOf(db).siteOverview.of(1);
    expect(overview[0]?.sites[0]?.state).toBe('unreachable');
  });

  it('never fails the check when the hub or the push service is down', async () => {
    const { live } = await setup(true, pushService('offline'));
    const service = live(hubs(true).namespace);
    await expect(service.started(1, site, 'now')).resolves.toBeUndefined();
    await expect(
      service.finished(1, site, {
        before: found(0),
        after: found(2),
        at: 'now',
      }),
    ).resolves.toBeUndefined();
  });
});

const narrator = new ChangeNarrator();

describe('problemsIn', () => {
  it('counts errors and warnings, not hints', () => {
    expect(narrator.problemsIn({ errors: 2, warnings: 3, hints: 9 })).toBe(5);
  });
});

describe('describeChange', () => {
  it('says a site that did not answer', () => {
    expect(narrator.describeChange('a.test', found(0), null)?.title).toBe(
      'a.test did not answer',
    );
  });

  it('says nothing about a first check that found no errors', () => {
    expect(narrator.describeChange('a.test', null, found(0, 4))).toBeNull();
  });

  it('says a first check that found errors', () => {
    expect(narrator.describeChange('a.test', null, found(2, 1))?.title).toBe(
      'a.test is broken',
    );
  });

  it('says a site broke, with the number it had before', () => {
    const message = narrator.describeChange('a.test', found(0, 2), found(3, 2));
    expect(message?.title).toBe('a.test is broken');
    expect(message?.body).toBe('Now 5 problems, 3 of them errors (was 2).');
  });

  it('says a site was fixed', () => {
    const message = narrator.describeChange('a.test', found(2), found(0, 1));
    expect(message?.title).toBe('a.test is fixed');
    expect(message?.body).toContain('1 problem left (was 2)');
  });

  it('says the number of problems changed while it stayed broken', () => {
    const message = narrator.describeChange('a.test', found(2), found(5));
    expect(message?.title).toBe('a.test changed');
    expect(message?.body).toBe('Now 5 problems (was 2).');
  });

  it('says nothing when the number is the same', () => {
    expect(
      narrator.describeChange('a.test', found(2, 1), found(1, 2)),
    ).toBeNull();
  });
});
