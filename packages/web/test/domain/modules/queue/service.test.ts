import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';
import { ScannerService } from '@/domain/modules/scans';

import {
  LEASE_MS,
  SCAN_DEAD_LETTER_NAME,
  STALE_MS,
} from '@/domain/modules/queue/model';
import { QueueService, RetryBackoff } from '@/domain/modules/queue/service';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { double } from '../../../helpers/double';
import { captureLogs } from '../../../helpers/logs';
import type { ScanJob, ScanMessage } from '@/domain/modules/queue';

const retryBackoff = new RetryBackoff();

const logs = captureLogs();

const NOW = new Date('2026-01-01T12:00:00.000Z');

const deployment = (sha: string): ScanJob => ({
  kind: 'deployment',
  installationId: 5,
  userId: 7,
  deployed: {
    environment: 'production',
    name: 'production',
    repo: 'acme/site',
    sha,
    url: null,
  },
});

const recheck: ScanJob = {
  kind: 'recheck',
  userId: 7,
  host: 'a.test',
  repo: 'acme/a',
};

const setup = () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  const db = createDatabase(made.d1);
  const sent: ScanMessage[] = [];
  const queue = {
    send: async (message: ScanMessage) => {
      sent.push(message);
    },
  };
  const service = new QueueService(db, new ScannerService());
  return { made, db, sent, queue, service };
};

/** A message that notes what the consumer did with it. */
const message = (body: ScanMessage, attempts = 1) => {
  const calls: string[] = [];
  return {
    calls,
    body,
    attempts,
    ack: () => calls.push('ack'),
    retry: (options?: { delaySeconds?: number }) =>
      calls.push(`retry ${options?.delaySeconds}`),
  };
};

describe('backoffSeconds', () => {
  it('doubles from half a minute up to ten minutes', () => {
    expect(
      [1, 2, 3, 4, 5, 6, 20].map((n) => retryBackoff.backoffSeconds(n)),
    ).toEqual([30, 60, 120, 240, 480, 600, 600]);
  });
});

describe('enqueueScan', () => {
  it('stores the job and sends one message naming its key', async () => {
    const { service, sent, queue } = setup();
    expect(await service.enqueueScan(queue, deployment('a'), NOW)).toBe(true);
    expect(sent).toEqual([{ key: 'deploy:acme/site', seq: 1 }]);
  });

  it('sends a message for each deployment, which then share the newest job', async () => {
    const { service, sent, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    await service.enqueueScan(queue, deployment('b'), NOW);
    expect(sent.map((m) => m.seq)).toEqual([1, 2]);
    const ran: ScanJob[] = [];
    const first = message(sent[0]!);
    const second = message(sent[1]!);
    const run = async (_name: string, job: ScanJob) => {
      ran.push(job);
    };
    await service.consumeScans({ messages: double([first, second]) }, { run });
    expect(ran).toEqual([deployment('b')]);
    expect(first.calls).toEqual(['ack']);
    expect(second.calls).toEqual(['ack']);
  });

  it('sends a re-check once while one is waiting', async () => {
    const { service, sent, queue } = setup();
    expect([
      await service.enqueueScan(queue, recheck, NOW),
      await service.enqueueScan(queue, recheck, NOW),
    ]).toEqual([true, false]);
    expect(sent).toHaveLength(1);
  });

  it('sends a re-check again when the waiting one is stale', async () => {
    const { service, queue } = setup();
    await service.enqueueScan(queue, recheck, NOW);
    const later = new Date(NOW.getTime() + STALE_MS + 1);
    expect(await service.enqueueScan(queue, recheck, later)).toBe(true);
  });

  it('fails when there is no queue', async () => {
    const { service } = setup();
    await expect(
      service.enqueueScan(undefined, deployment('a'), NOW),
    ).rejects.toThrow('not available');
  });
});

describe('consumeScans', () => {
  it('runs the job in the object named by its key and number, then forgets it', async () => {
    const { service, sent, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    const names: string[] = [];
    const msg = message(sent[0]!);
    await service.consumeScans(
      { messages: double([msg]) },
      {
        now: () => NOW,
        run: async (name) => {
          names.push(name);
        },
      },
    );
    expect(names).toEqual(['deploy:acme/site#1']);
    expect(msg.calls).toEqual(['ack']);
    const again = message({ key: 'deploy:acme/site', seq: 1 });
    await service.consumeScans(
      { messages: double([again]) },
      { now: () => NOW, run: async () => undefined },
    );
    expect(again.calls).toEqual(['ack']);
  });

  it('retries a failed job with a delay and keeps it for the retry', async () => {
    const { service, sent, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    const failing = message(sent[0]!, 2);
    await service.consumeScans(
      { messages: double([failing]) },
      {
        now: () => NOW,
        run: async () => {
          throw new Error('container full');
        },
      },
    );
    expect(failing.calls).toEqual(['retry 60']);
    expect(logs.args('error')).toContainEqual([
      'scan job failed',
      expect.objectContaining({ key: 'deploy:acme/site', attempt: 2 }),
    ]);
    const ran: string[] = [];
    const retry = message(sent[0]!, 3);
    await service.consumeScans(
      { messages: double([retry]) },
      {
        now: () => NOW,
        run: async (name) => {
          ran.push(name);
        },
      },
    );
    expect(ran).toEqual(['deploy:acme/site#1']);
    expect(retry.calls).toEqual(['ack']);
  });

  it('waits while another consumer holds the job, and takes it once the lease has run out', async () => {
    const { service, sent, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    let release: () => void = () => undefined;
    const running = service.consumeScans(
      { messages: double([message(sent[0]!)]) },
      {
        now: () => NOW,
        run: async () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      },
    );
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    const waiting = message(sent[0]!, 1);
    await service.consumeScans(
      { messages: double([waiting]) },
      { now: () => NOW, run: async () => undefined },
    );
    expect(waiting.calls).toEqual(['retry 30']);
    const expired = message(sent[0]!, 2);
    const names: string[] = [];
    await service.consumeScans(
      { messages: double([expired]) },
      {
        now: () => new Date(NOW.getTime() + LEASE_MS + 1),
        run: async (name) => {
          names.push(name);
        },
      },
    );
    expect(names).toEqual(['deploy:acme/site#1']);
    release();
    await running;
  });

  it('drops a job that cannot be read, since no retry would read it either', async () => {
    const { db, service } = setup();
    await new QueueService(db, new ScannerService()).pending.putPending(
      'bad',
      '{nope',
      NOW.toISOString(),
      {
        force: true,
        staleBefore: NOW.toISOString(),
      },
    );
    const msg = message({ key: 'bad', seq: 1 });
    const ran: string[] = [];
    const run = async (name: string) => {
      ran.push(name);
    };
    await service.consumeScans(
      { messages: double([msg]) },
      { now: () => NOW, run },
    );
    expect(ran).toEqual([]);
    expect(msg.calls).toEqual(['ack']);
  });

  it('drops a job that is JSON but not a scan job', async () => {
    const { db, service } = setup();
    await new QueueService(db, new ScannerService()).pending.putPending(
      'shaped',
      '{"kind":"unknown"}',
      NOW.toISOString(),
      {
        force: true,
        staleBefore: NOW.toISOString(),
      },
    );
    const msg = message({ key: 'shaped', seq: 1 });
    const ran: string[] = [];
    const run = async (name: string) => {
      ran.push(name);
    };
    await service.consumeScans(
      { messages: double([msg]) },
      { now: () => NOW, run },
    );
    expect(ran).toEqual([]);
    expect(msg.calls).toEqual(['ack']);
  });
});

describe('sweepPending', () => {
  it('sends again a job that waited too long, and only once for a while', async () => {
    const { service, sent, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    const later = new Date(NOW.getTime() + STALE_MS + 1);
    expect(await service.sweepPending(queue, later)).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ key: 'deploy:acme/site', seq: 1 });
    expect(await service.sweepPending(queue, later)).toBe(0);
  });

  it('leaves a job that has not waited long', async () => {
    const { service, queue } = setup();
    await service.enqueueScan(queue, deployment('a'), NOW);
    expect(await service.sweepPending(queue, NOW)).toBe(0);
  });
});

describe('logDeadLetters', () => {
  it('logs each message that ran out of retries and acknowledges it', () => {
    const msg = message({ key: 'deploy:acme/site', seq: 4 }, 6);
    setup().service.logDeadLetters({ messages: double([msg]) });
    expect(logs.args('error')).toContainEqual([
      'scan job dead-lettered',
      { key: 'deploy:acme/site', seq: 4 },
      { attempts: 6 },
    ]);
    expect(msg.calls).toEqual(['ack']);
  });
});

describe('QueueService.handle', () => {
  it('logs the dead-letter queue and runs the scan queue through the scanner objects', async () => {
    const { service } = setup();
    const fetched: { name: string; body: unknown }[] = [];
    let named = '';
    const namespace = {
      idFromName: (name: string) => {
        named = name;
        return name;
      },
      get: () => ({
        fetch: async (request: Request) => {
          fetched.push({ name: named, body: await request.json() });
          return new Response(null, { status: 200 });
        },
      }),
    };
    await service.enqueueScan({ send: async () => undefined }, recheck, NOW);
    const live = message({ key: 'site:7:a.test', seq: 1 });
    await service.handle(
      double({ queue: 'plumbline-scans', messages: [live] }),
      namespace,
    );
    expect(fetched).toEqual([{ name: 'site:7:a.test#1', body: recheck }]);
    expect(live.calls).toEqual(['ack']);
    const dead = message({ key: 'x', seq: 1 });
    await service.handle(
      double({ queue: SCAN_DEAD_LETTER_NAME, messages: [dead] }),
      namespace,
    );
    expect(dead.calls).toEqual(['ack']);
    expect(fetched).toHaveLength(1);
  });

  it('retries the job when no scanner is bound', async () => {
    const { service } = setup();
    await service.enqueueScan({ send: async () => undefined }, recheck, NOW);
    const live = message({ key: 'site:7:a.test', seq: 1 });
    await service.handle(
      double({ queue: 'plumbline-scans', messages: [live] }),
      undefined,
    );
    expect(live.calls).toEqual(['retry 30']);
  });
});

describe('QueueService', () => {
  it('keeps the jobs it is given in its own table and names them through the scanner', async () => {
    const { service, sent, queue } = setup();
    expect(await service.enqueueScan(queue, recheck, NOW)).toBe(true);
    expect(sent).toEqual([{ key: 'site:7:a.test', seq: 1 }]);
    expect(
      await service.pending.claimPending(
        'site:7:a.test',
        NOW.toISOString(),
        '',
      ),
    ).toMatchObject({ state: 'claimed' });
  });
});
