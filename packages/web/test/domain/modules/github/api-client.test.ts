import { describe, expect, it } from '@jest/globals';

import { GithubApiClient } from '@/domain/modules/github/api-client';
import { generateKeyPairAsync } from '../../../helpers/crypto';
import type { GitHubConfig } from '@/domain/modules/github';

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
