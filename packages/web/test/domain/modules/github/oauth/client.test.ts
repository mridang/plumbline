import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { GitHubOAuthClient } from '@/domain/modules/github';

/** A fetch that answers every request with `answer`, and notes what it was asked. */
function fetchOf(
  answer: () => Response,
  seen: { url: string; init?: RequestInit }[] = [],
): typeof fetch {
  return async (input: unknown, init?: RequestInit) => {
    seen.push({ url: String(input), ...(init ? { init } : {}) });
    return answer();
  };
}

/** The JSON a request carried. */
const bodyOf = (init?: RequestInit): Record<string, unknown> =>
  z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(typeof init?.body === 'string' ? init.body : '{}'));

const CREDENTIALS = { clientId: 'cid', clientSecret: 'sec' };

describe('GitHubOAuthClient.authUrl', () => {
  it('sends the browser to GitHub with the client, the return address and the state', () => {
    const url = new URL(
      new GitHubOAuthClient(CREDENTIALS).authUrl({
        redirectUri: 'https://p.test/cb',
        state: 's1',
      }),
    );
    expect(url.origin + url.pathname).toBe(
      'https://github.com/login/oauth/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('redirect_uri')).toBe('https://p.test/cb');
    expect(url.searchParams.get('state')).toBe('s1');
  });
});

describe('GitHubOAuthClient.exchangeCode', () => {
  it('trades the code for the access token', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = new GitHubOAuthClient(
      CREDENTIALS,
      fetchOf(() => Response.json({ access_token: 'gho_1' }), seen),
    );
    const result = await client.exchangeCode({ code: 'c' });
    expect(result.ok && result.value.access_token).toBe('gho_1');
    expect(seen[0]?.url).toBe('https://github.com/login/oauth/access_token');
    expect(bodyOf(seen[0]?.init)).toEqual({
      client_id: 'cid',
      client_secret: 'sec',
      code: 'c',
    });
  });

  it('sends the return address when the code was asked for with one', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = new GitHubOAuthClient(
      CREDENTIALS,
      fetchOf(() => Response.json({ access_token: 'gho_1' }), seen),
    );
    await client.exchangeCode({ code: 'c', redirectUri: 'https://p.test/cb' });
    expect(bodyOf(seen[0]?.init)).toMatchObject({
      redirect_uri: 'https://p.test/cb',
    });
  });

  it('answers with the status when GitHub refuses', async () => {
    const result = await new GitHubOAuthClient(
      CREDENTIALS,
      fetchOf(() => new Response('no', { status: 500 })),
    ).exchangeCode({ code: 'c' });
    expect(result).toMatchObject({ ok: false, status: 500 });
  });

  it('answers with a failure when GitHub answers without a token', async () => {
    const result = await new GitHubOAuthClient(
      CREDENTIALS,
      fetchOf(() => Response.json({ error: 'bad_verification_code' })),
    ).exchangeCode({ code: 'c' });
    expect(result.ok).toBe(false);
  });

  it('needs the client secret', async () => {
    await expect(
      new GitHubOAuthClient({ clientId: 'cid' }).exchangeCode({ code: 'c' }),
    ).rejects.toThrow('clientSecret');
  });
});

describe('GitHubOAuthClient.getUserInfo', () => {
  it('reads who the token belongs to', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = new GitHubOAuthClient(
      CREDENTIALS,
      fetchOf(() => Response.json({ id: 9, login: 'mridang' }), seen),
    );
    const result = await client.getUserInfo('gho_1');
    expect(result.ok && result.value).toMatchObject({
      id: 9,
      login: 'mridang',
    });
    expect(new Headers(seen[0]?.init?.headers).get('authorization')).toBe(
      'Bearer gho_1',
    );
  });
});
