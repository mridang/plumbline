import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../helpers/db/sqlite-db';
import { graphOf } from '../../../helpers/graph';

/** A database where person 1 has a sign-in and, when asked, an approved assistant. */
function seeded(consented: boolean) {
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
    const { db } = seeded(false);
    expect(
      await services(db).identity.account.state.connectionState(1),
    ).toEqual({
      github: false,
      assistants: false,
    });
  });

  it('sees a linked GitHub account and an approved assistant', async () => {
    const { db } = seeded(true);
    await graphOf(db).github.links.linkAccount(1, { id: 10, login: 'ada' });
    expect(
      await services(db).identity.account.state.connectionState(1),
    ).toEqual({
      github: true,
      assistants: true,
    });
  });

  it('ignores other people’s assistants', async () => {
    const { db } = seeded(true);
    const state = await services(db).identity.account.state.connectionState(2);
    expect(state.assistants).toBe(false);
  });
});
