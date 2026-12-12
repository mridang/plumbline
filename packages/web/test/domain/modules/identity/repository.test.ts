import { describe, expect, it } from '@jest/globals';
import {
  UserRepository,
  SignInProviders,
} from '@/domain/modules/identity/repository';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';
import { graphOf } from '../../../helpers/graph';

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

/** A database where person 1 has a sign-in and, when asked, an approved assistant. */
function seededConsents(consented: boolean) {
  const made = sqliteDatabase(...APP_MIGRATIONS);
  made.raw
    .prepare(
      "INSERT INTO user (id, name, email, email_verified, created_at, updated_at, app_user_id) VALUES ('u1', 'A', 'a@b.com', 1, 0, 0, 1)",
    )
    .run();
  made.raw
    .prepare(
      "INSERT INTO oauth_client (id, client_id, redirect_uris) VALUES ('c', 'c', '[]')",
    )
    .run();
  if (consented) {
    made.raw
      .prepare(
        "INSERT INTO oauth_consent (id, client_id, user_id, scopes) VALUES ('k', 'c', 'u1', '[]')",
      )
      .run();
  }
  return made;
}

describe('connectionState', () => {
  it('is nothing connected for a new person', async () => {
    const { db } = seededConsents(false);
    expect(
      await services(db).identity.account.state.connectionState(1),
    ).toEqual({
      github: false,
      assistants: false,
    });
  });

  it('sees a linked GitHub account and an approved assistant', async () => {
    const { db } = seededConsents(true);
    await graphOf(db).github.links.linkAccount(1, { id: 10, login: 'ada' });
    expect(
      await services(db).identity.account.state.connectionState(1),
    ).toEqual({
      github: true,
      assistants: true,
    });
  });

  it('ignores other people’s assistants', async () => {
    const { db } = seededConsents(true);
    const state = await services(db).identity.account.state.connectionState(2);
    expect(state.assistants).toBe(false);
  });
});

/** A database where person 7 has signed in with the given providers. */
function withProviders(...providers: readonly string[]) {
  const { db, raw } = sqliteDatabase(...APP_MIGRATIONS);
  raw
    .prepare(
      "INSERT INTO user (id, name, email, email_verified, created_at, updated_at, app_user_id) VALUES ('u', 'n', 'a@b.com', 1, 0, 0, 7)",
    )
    .run();
  for (const [index, provider] of providers.entries()) {
    raw
      .prepare(
        "INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at) VALUES (?, ?, ?, 'u', 0, 0)",
      )
      .run(`a${index}`, `p${index}`, provider);
  }
  return new SignInProviders(db);
}

describe('signedInWithGithub', () => {
  it('is true for a person with a GitHub account and no Google one', async () => {
    expect(await withProviders('github').signedInWithGithub(7)).toBe(true);
  });

  it('is false for a person who also signed in with Google', async () => {
    expect(await withProviders('github', 'google').signedInWithGithub(7)).toBe(
      false,
    );
  });

  it('is false for a person with Google alone, or no sign-in at all', async () => {
    expect(await withProviders('google').signedInWithGithub(7)).toBe(false);
    expect(await withProviders().signedInWithGithub(7)).toBe(false);
  });
});
