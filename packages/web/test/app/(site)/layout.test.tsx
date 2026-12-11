import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import SiteLayout from '@/app/(site)/layout';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { AUTH_ENV, pageSession, signUp } from '../../helpers/session';
import { htmlAt } from '../../helpers/render';

let restore: () => void;
let raw: ReturnType<typeof sqliteD1>['raw'];
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** The layout around a page, rendered as the server would. */
async function layout(): Promise<string> {
  return htmlAt(await SiteLayout({ children: <p>page</p> }), {
    pathname: '/dashboard',
  });
}

beforeEach(() => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...pageSession(() => cookie),
  });
  cookie = null;
});

afterEach(() => restore());

describe('SiteLayout', () => {
  it('offers to sign in when nobody is signed in', async () => {
    expect(await layout()).toContain('href="/login"');
  });

  it('shows the dashboard and the account menu to the person signed in', async () => {
    cookie = await signUp(raw, 1, 'ada@example.com');
    raw.prepare("UPDATE users SET name = 'Ada' WHERE id = 1").run();
    const out = await layout();
    expect(out).toContain('href="/dashboard"');
    expect(out).toContain('Hi Ada');
  });
});
