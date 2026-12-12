import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';
import { GithubApiClient } from '@/domain/modules/client/service';
import { GitHubOAuthClient } from '@/domain/modules/client';
import { generateKeyPairAsync } from '../../../helpers/crypto';
import type { GitHubConfig } from '@/domain/modules/client';

const { privateKey } = await generateKeyPairAsync('rsa', {
  modulusLength: 2048,
});

const CONFIG: GitHubConfig = {
  appId: '123',
  slug: 'plumbline',
  clientId: 'cid',
  clientSecret: 'sec',
  privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
  webhookSecret: 'hook',
};

/** A fetch that answers by the start of the address, and notes what it was asked. */
function fetchOf(
  answers: Record<string, () => Response>,
  seen: { url: string; init?: RequestInit }[] = [],
): typeof fetch {
  return async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, ...(init ? { init } : {}) });
    const key = Object.keys(answers).find((prefix) => url.startsWith(prefix));
    if (!key) {
      throw new Error(`unexpected ${url}`);
    }
    return answers[key]!();
  };
}

describe('userToken', () => {
  const url = 'https://github.com/login/oauth/access_token';

  it('trades the code for the access token', async () => {
    const token = await new GithubApiClient(
      CONFIG,
      fetchOf({ [url]: () => Response.json({ access_token: 'gho_1' }) }),
    ).userToken('code');
    expect(token).toBe('gho_1');
  });

  it('fails with the status when GitHub refuses', async () => {
    await expect(
      new GithubApiClient(
        CONFIG,
        fetchOf({ [url]: () => new Response('no', { status: 500 }) }),
      ).userToken('c'),
    ).rejects.toThrow('500');
  });

  it('fails when GitHub answers without a token', async () => {
    await expect(
      new GithubApiClient(
        CONFIG,
        fetchOf({ [url]: () => Response.json({ error: 'bad_code' }) }),
      ).userToken('c'),
    ).rejects.toThrow('refused the sign-in code');
  });
});

describe('identify', () => {
  it('reads who the token belongs to and the installations they can reach', async () => {
    const who = await new GithubApiClient(
      CONFIG,
      fetchOf({
        'https://api.github.com/user/installations': () =>
          Response.json({
            installations: [
              { id: 5, account: { login: 'acme' } },
              { id: 6, account: null },
            ],
          }),
        'https://api.github.com/user': () =>
          Response.json({ id: 9, login: 'mridang' }),
      }),
    ).identify('gho_1');
    expect(who).toEqual({
      id: 9,
      login: 'mridang',
      name: null,
      picture: null,
      installations: [
        { id: 5, account: 'acme' },
        { id: 6, account: 'mridang' },
      ],
    });
  });

  it('fails with the status when GitHub will not say who the person is', async () => {
    await expect(
      new GithubApiClient(
        CONFIG,
        fetchOf({
          'https://api.github.com/user/installations': () =>
            Response.json({ installations: [] }),
          'https://api.github.com/user': () =>
            new Response('no', { status: 401 }),
        }),
      ).identify('gho_1'),
    ).rejects.toMatchObject({ status: 401 });
  });
});

describe('accessibleRepositories', () => {
  it('lists the repositories of each installation, once and without the archived', async () => {
    const asked: string[] = [];
    const fetcher = (async (input: unknown) => {
      asked.push(String(input));
      return String(input).includes('/installations/5/')
        ? Response.json({
            repositories: [
              { full_name: 'acme/site', archived: false },
              { full_name: 'acme/old', archived: true },
            ],
          })
        : Response.json({
            repositories: [
              { full_name: 'acme/site' },
              { full_name: 'mridang/blog' },
            ],
          });
    }) as typeof fetch;
    expect(
      await new GithubApiClient(CONFIG, fetcher).accessibleRepositories('tok', [
        { id: 5 },
        { id: 6 },
      ]),
    ).toEqual(['acme/site', 'mridang/blog']);
    expect(asked.map((url) => new URL(url).pathname)).toEqual([
      '/user/installations/5/repositories',
      '/user/installations/6/repositories',
    ]);
  });

  it('is empty for a person with no installation', async () => {
    expect(
      await new GithubApiClient(CONFIG, fetch).accessibleRepositories(
        'tok',
        [],
      ),
    ).toEqual([]);
  });
});

describe('installationClient', () => {
  it('gives a client that acts with the installation token', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = await new GithubApiClient(
      CONFIG,
      fetchOf(
        {
          'https://api.github.com/app/installations/42/access_tokens': () =>
            Response.json({ token: 'ghs_abc' }),
          'https://api.github.com/installation/repositories': () =>
            Response.json({ repositories: [{ full_name: 'acme/site' }] }),
        },
        seen,
      ),
    ).installationClient(42);
    const repositories = await client.repositories();
    expect(repositories.map((repo) => repo.full_name)).toEqual(['acme/site']);
    const call = seen.find((s) => s.url.includes('/installation/repositories'));
    expect(new Headers(call?.init?.headers).get('authorization')).toBe(
      'Bearer ghs_abc',
    );
  });

  it('fails with the status when GitHub refuses the token', async () => {
    await expect(
      new GithubApiClient(
        CONFIG,
        fetchOf({
          'https://api.github.com/app/installations/42/access_tokens': () =>
            new Response('no', { status: 404 }),
        }),
      ).installationClient(42),
    ).rejects.toMatchObject({ status: 404 });
  });
});

/** A fetch that answers every request with `answer`, and notes what it was asked. */
function answeringFetch(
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
      answeringFetch(() => Response.json({ access_token: 'gho_1' }), seen),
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
      answeringFetch(() => Response.json({ access_token: 'gho_1' }), seen),
    );
    await client.exchangeCode({ code: 'c', redirectUri: 'https://p.test/cb' });
    expect(bodyOf(seen[0]?.init)).toMatchObject({
      redirect_uri: 'https://p.test/cb',
    });
  });

  it('answers with the status when GitHub refuses', async () => {
    const result = await new GitHubOAuthClient(
      CREDENTIALS,
      answeringFetch(() => new Response('no', { status: 500 })),
    ).exchangeCode({ code: 'c' });
    expect(result).toMatchObject({ ok: false, status: 500 });
  });

  it('answers with a failure when GitHub answers without a token', async () => {
    const result = await new GitHubOAuthClient(
      CREDENTIALS,
      answeringFetch(() => Response.json({ error: 'bad_verification_code' })),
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
      answeringFetch(() => Response.json({ id: 9, login: 'mridang' }), seen),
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
