import { describe, expect, it } from '@jest/globals';

import { GithubSignInRepository } from '@/domain/modules/github/repositories/sign-in';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../../helpers/db/sqlite-db';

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
  return new GithubSignInRepository(db);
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
