import { describe, expect, it } from '@jest/globals';
import {
  AccessRepository,
  ACCESS_TTL_MS,
  MAX_REPOSITORIES,
  AccessWindow,
} from '@/domain/modules/repositories/access';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const accessWindow = new AccessWindow();

const made = () => {
  const { d1, raw } = sqliteD1(...APP_MIGRATIONS);
  return { db: createDatabase(d1), raw };
};

const rows = (raw: ReturnType<typeof made>['raw'], user: number) =>
  raw
    .prepare(
      'SELECT repo FROM user_repositories WHERE user_id = ? ORDER BY repo',
    )
    .all(user)
    .map((row) => String(row['repo']));

describe('replaceAccess', () => {
  it('keeps the repositories given, once each', async () => {
    const { db, raw } = made();
    await new AccessRepository(db).replaceAccess(1, [
      'acme/b',
      'acme/a',
      'acme/a',
    ]);
    expect(rows(raw, 1)).toEqual(['acme/a', 'acme/b']);
  });

  it('replaces what was kept before, for that person only', async () => {
    const { db, raw } = made();
    await new AccessRepository(db).replaceAccess(1, ['acme/a', 'acme/b']);
    await new AccessRepository(db).replaceAccess(2, ['acme/z']);
    await new AccessRepository(db).replaceAccess(1, ['acme/c']);
    expect(rows(raw, 1)).toEqual(['acme/c']);
    expect(rows(raw, 2)).toEqual(['acme/z']);
  });

  it('keeps nothing for a person who can reach nothing now', async () => {
    const { db, raw } = made();
    await new AccessRepository(db).replaceAccess(1, ['acme/a']);
    await new AccessRepository(db).replaceAccess(1, []);
    expect(rows(raw, 1)).toEqual([]);
  });

  it('keeps no more than the limit, and any name safely', async () => {
    const { db, raw } = made();
    const many = Array.from(
      { length: MAX_REPOSITORIES + 5 },
      (_, index) => `o/r${index}`,
    );
    await new AccessRepository(db).replaceAccess(1, [
      ...many,
      `o/it's "quoted"`,
    ]);
    expect(rows(raw, 1)).toHaveLength(MAX_REPOSITORIES);
  });
});

describe('peopleWithAccess', () => {
  const NOW = Date.parse('2026-01-01T12:00:00.000Z');

  it('finds the people who can see a repository, and no others', async () => {
    const { db } = made();
    const at = new Date(NOW).toISOString();
    await new AccessRepository(db).replaceAccess(1, ['acme/a', 'acme/b'], at);
    await new AccessRepository(db).replaceAccess(2, ['acme/a'], at);
    await new AccessRepository(db).replaceAccess(3, ['acme/other'], at);
    const people = await new AccessRepository(db).peopleWithAccess(
      'acme/a',
      NOW,
    );
    expect(people.toSorted((a, b) => a - b)).toEqual([1, 2]);
    expect(
      await new AccessRepository(db).peopleWithAccess('acme/none', NOW),
    ).toEqual([]);
  });

  it('stops honouring what GitHub said once it is older than the limit', async () => {
    const { db } = made();
    await new AccessRepository(db).replaceAccess(
      1,
      ['acme/a'],
      new Date(NOW).toISOString(),
    );
    expect(
      await new AccessRepository(db).peopleWithAccess(
        'acme/a',
        NOW + ACCESS_TTL_MS - 1,
      ),
    ).toEqual([1]);
    expect(
      await new AccessRepository(db).peopleWithAccess(
        'acme/a',
        NOW + ACCESS_TTL_MS + 1,
      ),
    ).toEqual([]);
  });

  it('names at most the limit', async () => {
    const { db } = made();
    const at = new Date(NOW).toISOString();
    for (let user = 1; user <= 6; user += 1) {
      await new AccessRepository(db).replaceAccess(user, ['acme/a'], at);
    }
    expect(
      await new AccessRepository(db).peopleWithAccess('acme/a', NOW, 4),
    ).toHaveLength(4);
  });
});

describe('cutoffOf', () => {
  it('is the limit before now', () => {
    expect(accessWindow.cutoffOf(Date.parse('2026-01-02T00:00:00.000Z'))).toBe(
      '2026-01-01T12:00:00.000Z',
    );
  });
});
