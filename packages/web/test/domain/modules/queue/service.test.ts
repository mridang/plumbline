import { describe, expect, it } from '@jest/globals';

import { QueueService } from '@/domain/modules/queue';
import { FREE_LIMITS, PAID_LIMITS } from '@/domain/modules/queue';
import type { ScanMessage } from '@/domain/modules/queue';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { createDatabase } from '@/domain/db';

const NOW = new Date('2026-01-01T12:00:00.000Z');

/** A queue service over a fresh database, whose parts are small real objects of the test. */
const setup = () => {
  const sent: ScanMessage[] = [];
  const sender = {
    send: async (message: ScanMessage) => {
      sent.push(message);
    },
  };
  const service = new QueueService({
    db: createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
    dueSites: {
      of: async () => [{ user_id: 7, host: 'a.test', repo: 'acme/a' }],
    },
    installations: {
      isConfigured: () => false,
      staleInstallation: async () => undefined,
      touchInstallation: async () => undefined,
      syncAsApp: async () => undefined,
    },
    scanner: {
      keyOf: (job) =>
        job.kind === 'recheck' ? `site:${job.userId}:${job.host}` : 'deploy',
      runJobThrough: async () => undefined,
    },
    sender,
  });
  return { service, sent, sender };
};

describe('QueueService', () => {
  it('keeps the jobs it is given in its own table and names them through the scanner', async () => {
    const { service, sent, sender } = setup();
    expect(
      await service.scans.enqueueScan(
        sender,
        { kind: 'recheck', userId: 7, host: 'a.test', repo: 'acme/a' },
        NOW,
      ),
    ).toBe(true);
    expect(sent).toEqual([{ key: 'site:7:a.test', seq: 1 }]);
    expect(
      await service.pending.claimPending(
        'site:7:a.test',
        NOW.toISOString(),
        '',
      ),
    ).toMatchObject({ state: 'claimed' });
  });

  it('leaves a re-check of each due site when the trigger fires', async () => {
    const { service, sent } = setup();
    await service.trigger.scheduled({});
    expect(sent).toEqual([{ key: 'site:7:a.test', seq: 1 }]);
  });

  it('reads the plan from the settings', () => {
    const { service } = setup();
    expect(service.limits.readLimits({})).toBe(FREE_LIMITS);
    expect(service.limits.readLimits({ WORKERS_PLAN: 'paid' })).toBe(
      PAID_LIMITS,
    );
  });
});
