import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { DELETE } from '@/app/api/users/self/github/route';

import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../../../helpers/session';
import { graphOf } from '../../../../../helpers/graph';

const ORIGIN = 'https://plumbline.test';

let made: ReturnType<typeof sqliteD1>;
let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, AUTH_ENV);
  cookie = await signUp(made.raw, 7);
});
afterEach(() => restore());

const del = async (
  headers: Record<string, string> = {},
  as: string | null = cookie,
) =>
  DELETE(
    new Request(`${ORIGIN}/api/users/self/github`, {
      method: 'DELETE',
      headers: { ...(as ? { cookie: as } : {}), ...headers },
    }),
  );

describe('DELETE /api/users/self/github', () => {
  it('forgets the connected account, with its installations', async () => {
    const db = createDatabase(made.d1);
    await graphOf(db).github.links.linkAccount(7, { id: 9, login: 'mridang' });
    const response = await del();
    expect(response.status).toBe(204);
    expect(
      made.raw.prepare('SELECT COUNT(*) AS n FROM github_links').get(),
    ).toEqual({
      n: 0,
    });
  });

  it('answers 404 as a problem when no account is connected', async () => {
    const response = await del();
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });

  it('forgets no one else’s account', async () => {
    const db = createDatabase(made.d1);
    await signUp(made.raw, 8);
    await graphOf(db).github.links.linkAccount(8, { id: 10, login: 'other' });
    const response = await del();
    expect(response.status).toBe(404);
    expect(
      made.raw.prepare('SELECT COUNT(*) AS n FROM github_links').get(),
    ).toEqual({
      n: 1,
    });
  });

  it('answers 401 without a session and 403 across sites', async () => {
    const refused = await del({}, null);
    expect(refused.status).toBe(401);
    const crossSite = await del({ origin: 'https://evil.test' });
    expect(crossSite.status).toBe(403);
  });
});
