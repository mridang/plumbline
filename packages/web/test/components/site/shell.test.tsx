import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { SiteShell } from '@/components/site/shell';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { AUTH_ENV, pageSession, signUp } from '../../helpers/session';

import { htmlAt } from '../render';

let restore: () => void;
let raw: ReturnType<typeof sqliteD1>['raw'];
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

/** The shell around a page, rendered as the server would. */
async function shell(): Promise<string> {
  return htmlAt(await SiteShell({ children: <p>page</p> }), {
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

describe('SiteShell', () => {
  it('puts the skip link first, then the header, the page in main, and the footer', async () => {
    const out = await shell();
    const order = [
      'href="#main"',
      '<header',
      '<main id="main"',
      '<p>page</p>',
      '<footer',
    ].map((marker) => out.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].toSorted((a, b) => a - b)).toEqual(order);
  });

  it('offers to sign in when nobody is signed in', async () => {
    expect(await shell()).toContain('href="/login"');
  });

  it('shows the dashboard and the account menu to the person signed in', async () => {
    cookie = await signUp(raw, 1, 'ada@example.com');
    raw.prepare("UPDATE users SET name = 'Ada' WHERE id = 1").run();
    const out = await shell();
    expect(out).toContain('href="/dashboard"');
    expect(out).toContain('Hi Ada');
  });
});
