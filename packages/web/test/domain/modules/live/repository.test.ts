import { describe, expect, it } from '@jest/globals';
import { KEEP_EVENTS } from '@/domain/modules/live/model';
import { LiveRepository } from '@/domain/modules/live/repository';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const made = () => {
  const { d1, raw } = sqliteD1(...APP_MIGRATIONS);
  return { db: createDatabase(d1), raw };
};

describe('appendEvent', () => {
  it('numbers events in order and keeps their text', async () => {
    const { db, raw } = made();
    const first = await new LiveRepository(db).appendEvent(1, { type: 'a' });
    const second = await new LiveRepository(db).appendEvent(1, { type: 'b' });
    expect(second).toBeGreaterThan(first);
    expect(
      raw.prepare('SELECT payload FROM live_events ORDER BY id').all(),
    ).toEqual([{ payload: '{"type":"a"}' }, { payload: '{"type":"b"}' }]);
  });

  it('keeps only the newest events of a person and leaves other people alone', async () => {
    const { db, raw } = made();
    await new LiveRepository(db).appendEvent(2, { other: true });
    for (let n = 0; n < KEEP_EVENTS + 20; n += 1) {
      await new LiveRepository(db).appendEvent(1, { n });
    }
    const mine = raw
      .prepare('SELECT COUNT(*) AS n FROM live_events WHERE user_id = 1')
      .get();
    const kept = Number(mine?.['n']);
    expect(kept).toBeLessThanOrEqual(KEEP_EVENTS + 1);
    expect(kept).toBeGreaterThan(KEEP_EVENTS - 1);
    expect(
      raw
        .prepare('SELECT COUNT(*) AS n FROM live_events WHERE user_id = 2')
        .get(),
    ).toEqual({ n: 1 });
  });
});
