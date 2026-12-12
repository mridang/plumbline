import { describe, expect, it } from '@jest/globals';
import { Services } from '@/domain/services';
import { ScannerService } from '@/domain/modules/scans';
import { createDatabase } from '@/domain/db';

import { RECHECK_AFTER_MS } from '@/domain/modules/trigger/model';
import { TriggerService } from '@/domain/modules/trigger/service';
import { FREE_LIMITS, PlanLimits } from '@/domain/modules/limits';
import { QueueService } from '@/domain/modules/queue';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { captureLogs } from '../../../helpers/logs';
import { graphOf } from '../../../helpers/graph';
import type { ScanQueue } from '@/domain/modules/trigger/model';

const logs = captureLogs();

/** A queue that keeps what it is sent. */
const queue = () => {
  const sent: { key: string; seq: number }[] = [];
  return {
    sent,
    send: async (message: { key: string; seq: number }) => {
      sent.push(message);
    },
  };
};

/** The services over `db`, with whatever settings the test names. */
const triggerOf = (
  db: ReturnType<typeof createDatabase>,
  env = {},
  sender?: ScanQueue,
) => {
  const graph = new Services(db, env);
  return {
    suite: graph.issues.state,
    disabled: graph.repositories.disabled,
    scheduledTrigger: new TriggerService(
      graph.findDueSites,
      {
        isConfigured: () => graph.github.config !== null,
        staleInstallation: async (before) =>
          graph.github.links.staleInstallation(before),
        touchInstallation: async (id, at) =>
          graph.github.links.touchInstallation(id, at),
        syncAsApp: async (userId, id) => {
          await graph.syncInstallation.run(userId, id);
        },
      },
      new QueueService(db, new ScannerService()),
      new PlanLimits(),
      sender,
    ),
  };
};

const start = new Date('2026-01-01T00:00:00.000Z');

describe('enqueueDueSites', () => {
  it('leaves a re-check of each site found through GitHub that was never checked', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'by-hand.test');
    const q = queue();
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => start,
      }),
    ).toBe(1);
    expect(q.sent).toEqual([{ key: 'site:1:a.test', seq: 1 }]);
  });

  it('does not send a site that is already waiting again', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    const q = queue();
    await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
      now: () => start,
    });
    const soon = new Date(start.getTime() + 600_000);
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => soon,
      }),
    ).toBe(0);
    expect(q.sent).toHaveLength(1);
  });

  it('leaves a site alone while it was checked less than six hours ago', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.markCheckedAt(
      1,
      'a.test',
      start.toISOString(),
    );
    const q = queue();
    const soon = new Date(start.getTime() + RECHECK_AFTER_MS - 1);
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => soon,
      }),
    ).toBe(0);
    const later = new Date(start.getTime() + RECHECK_AFTER_MS + 1);
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => later,
      }),
    ).toBe(1);
  });

  it('is due again after six hours', () => {
    expect(RECHECK_AFTER_MS).toBe(6 * 60 * 60 * 1000);
  });

  it('never re-checks a repository whose checks are off', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    await graphOf(db).domains.repository.addDomain(1, 'b.test', 'acme/b');
    await triggerOf(db).disabled.disableRepo(1, 'acme/a');
    const q = queue();
    await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
      now: () => start,
    });
    expect(q.sent.map((m) => m.key)).toEqual(['site:1:b.test']);
  });

  it('takes only a batch of sites at a time', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    for (let index = 0; index < FREE_LIMITS.scheduledBatch + 2; index += 1) {
      await graphOf(db).domains.repository.addDomain(
        1,
        `h${index}.test`,
        'acme/a',
      );
    }
    const q = queue();
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => start,
      }),
    ).toBe(FREE_LIMITS.scheduledBatch);
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(q, {
        now: () => start,
        batch: 2,
      }),
    ).toBe(0);
  });

  it('logs and goes on when a site cannot be queued', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    expect(
      await triggerOf(db).scheduledTrigger.enqueueDueSites(undefined, {
        now: () => start,
      }),
    ).toBe(0);
    expect(logs.args('error')).toContainEqual([
      're-check not queued',
      'a.test',
      expect.anything(),
    ]);
  });
});

describe('scheduled', () => {
  it('queues the due sites and returns without scanning', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    const db = createDatabase(made.d1);
    await graphOf(db).domains.repository.addDomain(1, 'a.test', 'acme/a');
    const q = queue();
    await triggerOf(db, {}, q).scheduledTrigger.scheduled({});
    expect(q.sent).toEqual([{ key: 'site:1:a.test', seq: 1 }]);
    expect(
      await graphOf(db).reports.history.latestRuns(1, 'a.test', 1),
    ).toEqual([]);
  });

  it('sends a job again that has waited for hours', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    const db = createDatabase(made.d1);
    await graphOf(db).queue.pending.putPending(
      'deploy:acme/a',
      '{}',
      '2020-01-01T00:00:00.000Z',
      {
        force: true,
        staleBefore: '2019-01-01T00:00:00.000Z',
      },
    );
    const q = queue();
    await triggerOf(db, {}, q).scheduledTrigger.scheduled({});
    expect(q.sent).toEqual([{ key: 'deploy:acme/a', seq: 1 }]);
  });

  it('does not fail when no queue is bound', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    await graphOf(createDatabase(made.d1)).domains.repository.addDomain(
      1,
      'a.test',
      'acme/a',
    );
    await expect(
      triggerOf(createDatabase(made.d1)).scheduledTrigger.scheduled({}),
    ).resolves.toBeUndefined();
  });
});

describe('resyncStaleInstallation', () => {
  const later = new Date(start.getTime() + RECHECK_AFTER_MS + 1000);

  it('reads an installation not read for six hours', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).github.links.saveInstallation(7, 99, 'acme');
    await graphOf(db).github.links.touchInstallation(99, start.toISOString());
    const calls: [number, number][] = [];
    await triggerOf(db).scheduledTrigger.resyncStaleInstallation(
      async (user, installation) => {
        calls.push([user, installation]);
      },
      () => later,
    );
    expect(calls).toEqual([[7, 99]]);
  });

  it('leaves a recently read installation alone', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).github.links.saveInstallation(7, 99, 'acme');
    await graphOf(db).github.links.touchInstallation(99, start.toISOString());
    const calls: [number, number][] = [];
    await triggerOf(db).scheduledTrigger.resyncStaleInstallation(
      async (user, installation) => {
        calls.push([user, installation]);
      },
      () => start,
    );
    expect(calls).toEqual([]);
  });

  it('does not fail the trigger when GitHub cannot be read', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).github.links.saveInstallation(7, 99, 'acme');
    await graphOf(db).github.links.touchInstallation(99, start.toISOString());
    await expect(
      triggerOf(db).scheduledTrigger.resyncStaleInstallation(
        async () => {
          throw new Error('down');
        },
        () => later,
      ),
    ).resolves.toBeUndefined();
  });

  it('does not try the same failing installation at every trigger', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    await graphOf(db).github.links.saveInstallation(7, 99, 'acme');
    await graphOf(db).github.links.saveInstallation(7, 100, 'beta');
    await graphOf(db).github.links.touchInstallation(99, start.toISOString());
    await graphOf(db).github.links.touchInstallation(
      100,
      new Date(start.getTime() + 1).toISOString(),
    );
    const calls: [number, number][] = [];
    const sync = async (user: number, installation: number) => {
      calls.push([user, installation]);
      if (calls.length === 1) {
        throw new Error('down');
      }
    };
    const trigger = triggerOf(db).scheduledTrigger;
    await trigger.resyncStaleInstallation(sync, () => later);
    await trigger.resyncStaleInstallation(sync, () => later);
    expect(calls).toEqual([
      [7, 99],
      [7, 100],
    ]);
  });
});
