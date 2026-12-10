import { describe, expect, it } from '@jest/globals';
import { decodeJwt, decodeProtectedHeader } from 'jose';

import { GitHubAppClient } from '@/lib/github';
import { generateKeyPairAsync } from '../../../../helpers/crypto';

/** Matches a bearer authorization header carrying a signed token. */
const BEARER_JWT_PATTERN = /^Bearer ey/u;

const { privateKey } = await generateKeyPairAsync('rsa', {
  modulusLength: 2048,
});

const CREDENTIALS = {
  appId: '123',
  slug: 'plumb line',
  privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
};

describe('GitHubAppClient.installUrl', () => {
  it('names the app’s install page and carries the state', () => {
    const install = new URL(new GitHubAppClient(CREDENTIALS).installUrl('s2'));
    expect(install.pathname).toBe('/apps/plumb%20line/installations/new');
    expect(install.searchParams.get('state')).toBe('s2');
  });
});

describe('GitHubAppClient.appJwt', () => {
  it('is an RS256 token issued by the app, valid for under ten minutes', async () => {
    const token = await new GitHubAppClient(CREDENTIALS).appJwt(1_000_000);
    expect(decodeProtectedHeader(token).alg).toBe('RS256');
    expect(decodeJwt(token)).toMatchObject({
      iss: '123',
      iat: 1_000_000 - 60,
      exp: 1_000_000 + 540,
    });
  });
});

describe('GitHubAppClient.installationToken', () => {
  const url = 'https://api.github.com/app/installations/42/access_tokens';

  it('trades the app token for an installation token', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const client = new GitHubAppClient(
      CREDENTIALS,
      async (input: unknown, init?: RequestInit) => {
        seen.push({ url: String(input), ...(init ? { init } : {}) });
        return Response.json({ token: 'ghs_abc' });
      },
    );
    const result = await client.installationToken(42);
    expect(result.ok && result.value.token).toBe('ghs_abc');
    expect(seen[0]?.url).toBe(url);
    expect(
      String(new Headers(seen[0]?.init?.headers).get('authorization')),
    ).toMatch(BEARER_JWT_PATTERN);
  });

  it('answers with the status when GitHub refuses', async () => {
    const client = new GitHubAppClient(
      CREDENTIALS,
      async () => new Response('no', { status: 404 }),
    );
    expect(await client.installationToken(42)).toMatchObject({
      ok: false,
      status: 404,
    });
  });
});
