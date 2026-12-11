import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { redirectedTo } from '../../../../helpers/redirect';
import { AUTH_ENV, pageSession, signUp } from '../../../../helpers/session';

import { html } from '../../../../components/render';

const { default: ConnectPage, metadata } =
  await import('@/app/(site)/(pages)/connect/page');

let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, {
    ...AUTH_ENV,
    ...pageSession(() => cookie, { host: 'plumbline.test' }),
  });
  cookie = await signUp(made.raw, 1);
});

afterEach(() => restore());

/** The page as the signed-in person sees it. */
async function page(): Promise<string> {
  return html(await ConnectPage());
}

describe('ConnectPage', () => {
  it('is titled for assistants (MCP)', () => {
    expect(metadata.title).toBe('Assistants (MCP)');
  });

  it('sends someone not signed in to sign in and back here', async () => {
    cookie = null;
    await expect(ConnectPage()).rejects.toEqual(
      redirectedTo('/auth/login?returnTo=%2Fconnect'),
    );
  });

  it('gives the MCP address on the origin the page is served from', async () => {
    expect(await page()).toContain('>https://plumbline.test/mcp</code>');
  });

  it('tells the assistant to name the server Plumbline', async () => {
    expect(await page()).toContain('name it Plumbline');
  });

  it('says what an assistant may read and change', async () => {
    expect(await page()).toContain(
      'Remove sites, and choose which checks run for each.',
    );
  });

  it('lists the connected apps', async () => {
    expect(await page()).toContain('Connected apps');
  });
});
