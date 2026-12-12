import { describe, expect, it } from '@jest/globals';
import { UserRepository } from '@/domain/modules/identity/repository';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';

/** A database with every migration applied and two people in it. */
function seeded() {
  const made = sqliteDatabase(...APP_MIGRATIONS);
  const user = made.raw.prepare(
    "INSERT INTO users (id, email, created_at, updated_at) VALUES (?, ?, '2026-01-01', '2026-01-01')",
  );
  user.run(1, 'a@b.com');
  user.run(2, 'c@d.com');
  return made;
}

describe('claimUser', () => {
  it('makes a record for a person seen for the first time', async () => {
    const { db } = seeded();
    const user = await new UserRepository(db).claimUser({
      email: 'new@b.com',
      name: 'New',
      picture: 'https://x/p.png',
    });
    expect(user).toMatchObject({
      id: 3,
      email: 'new@b.com',
      name: 'New',
      picture: 'https://x/p.png',
    });
  });

  it('gives back the record kept under the same email, whatever its case', async () => {
    const { db } = seeded();
    const user = await new UserRepository(db).claimUser({ email: 'A@B.com' });
    expect(user.id).toBe(1);
  });

  it('makes no second record for a person who signs in again', async () => {
    const { db, raw } = seeded();
    await new UserRepository(db).claimUser({ email: 'a@b.com' });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({
      n: 2,
    });
  });
});

describe('getUserById', () => {
  it('finds a person', async () => {
    const { db } = seeded();
    const user = await new UserRepository(db).getUserById(2);
    expect(user?.email).toBe('c@d.com');
  });

  it('is undefined for someone who is not there', async () => {
    const { db } = seeded();
    expect(await new UserRepository(db).getUserById(99)).toBeUndefined();
  });
});
