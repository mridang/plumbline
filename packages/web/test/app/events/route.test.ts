import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { GET } from '@/app/events/route';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from '../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../helpers/session';

let restore: () => void;
/** The Cookie header of the signed-in caller, or null for nobody. */
let cookie: string | null;
const asked: { name: string; resume: string | null }[] = [];

beforeEach(async () => {
  asked.length = 0;
  const USER_HUB = {
    idFromName: (name: string) => name,
    get: (name: string) => ({
      fetch: async (_url: string, init?: RequestInit) => {
        asked.push({
          name,
          resume: new Headers(init?.headers).get('last-event-id'),
        });
        return new Response('data', {
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    }),
  };
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { ...AUTH_ENV, USER_HUB });
  cookie = await signUp(made.raw, 7);
});
afterEach(() => restore());

describe('GET /events', () => {
  it('opens the stream of the signed-in person, and no one else’s', async () => {
    const response = await GET(
      new Request('https://plumbline.test/events', {
        headers: cookie ? { cookie } : {},
      }),
    );
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(asked).toEqual([{ name: '7', resume: null }]);
  });

  it('resumes after the position the browser last saw', async () => {
    await GET(
      new Request('https://plumbline.test/events', {
        headers: { cookie: cookie ?? '', 'last-event-id': '41' },
      }),
    );
    expect(asked[0]?.resume).toBe('41');
  });

  it('opens nothing without a session', async () => {
    const response = await GET(new Request('https://plumbline.test/events'));
    expect(response.status).toBe(401);
    expect(asked).toEqual([]);
  });
});
