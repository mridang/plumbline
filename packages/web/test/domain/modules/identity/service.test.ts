import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { SITE_URL } from '@/domain/shell/site';
import { services } from '@/domain/services';
import { ClientMetadataClient } from '@/domain/modules/identity/service';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { AUTH_ENV, signUp } from '../../../helpers/session';
import { DEPLOYED_APP, GITHUB_ENV, FakeGitHub } from '../../../helpers/github';
import { double } from '../../../helpers/double';
import { testServices } from '../../../helpers/graph';
import type { User } from '@/domain/modules/identity';

let restore: () => void;

beforeEach(() => {
  restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1, AUTH_ENV);
});

afterEach(() => restore());

describe('cookiesOf', () => {
  it('keeps the cookies of the library’s answer and drops the body headers', () => {
    const headers = services().identity.cookiesOf(
      new Response('{}', {
        headers: {
          'set-cookie': 'a=b',
          'content-type': 'application/json',
          'content-length': '2',
        },
      }),
    );
    expect(headers.get('set-cookie')).toBe('a=b');
    expect(headers.has('content-type')).toBe(false);
    expect(headers.has('content-length')).toBe(false);
  });
});

describe('instance', () => {
  it('is built once and handed back each time', () => {
    const { identity: auth } = services();
    expect(auth.instance).toBe(auth.instance);
  });
});

describe('refreshGitHubAccess', () => {
  let restoreGitHub: () => void;
  let made: ReturnType<typeof sqliteD1>;

  beforeEach(() => {
    const github = new FakeGitHub();
    github.answers(DEPLOYED_APP);
    made = sqliteD1(...APP_MIGRATIONS);
    restoreGitHub = installCloudflareContext(made.d1, {
      ...AUTH_ENV,
      ...GITHUB_ENV,
      fetcher: github.fetcher,
    });
  });

  afterEach(() => restoreGitHub());

  it('reads the repositories the person can reach into access', async () => {
    const cookie = await signUp(made.raw, 1);
    made.raw
      .prepare(
        "INSERT INTO account (id, account_id, provider_id, user_id, access_token, created_at, updated_at) SELECT 'gh', '9', 'github', id, 'gho_1', 0, 0 FROM user WHERE app_user_id = 1",
      )
      .run();
    await services().identity.refreshGitHubAccess(
      new Response(null, { headers: { 'set-cookie': `${cookie}; Path=/` } }),
    );
    expect(
      made.raw.prepare('SELECT user_id, repo FROM user_repositories').all(),
    ).toEqual([{ user_id: 1, repo: 'acme/site' }]);
  });
});

describe('redirect URIs', () => {
  let restoreRedirects: () => void;

  beforeEach(() => {
    restoreRedirects = installCloudflareContext(
      sqliteD1(...APP_MIGRATIONS).d1,
      { ...AUTH_ENV, ...GITHUB_ENV },
    );
  });

  afterEach(() => restoreRedirects());

  /** The redirect_uri a provider's authorization URL asks it to send people back to. */
  const redirectUriOf = async (provider: 'google' | 'github') => {
    const start = await services().identity.instance.api.signInSocial({
      body: { provider, callbackURL: '/' },
      headers: new Headers(),
      asResponse: true,
    });
    const { url }: { url: string } = await start.json();
    return new URL(url).searchParams.get('redirect_uri');
  };

  it('sends Google the path it has registered', async () => {
    expect(await redirectUriOf('google')).toBe(`${SITE_URL}/auth/callback`);
  });

  it('sends GitHub the path it has registered', async () => {
    expect(await redirectUriOf('github')).toBe(
      `${SITE_URL}/auth/github/callback`,
    );
  });
});

const { account } = testServices().identity;

describe('afterDeleted', () => {
  it('has nothing more to do', () => {
    expect(() =>
      account.afterDeleted(
        double<User>({ id: 7, email: 'someone@example.com' }),
      ),
    ).not.toThrow();
  });
});

describe('userResource', () => {
  const person: User = {
    id: 7,
    email: 'ada@example.com',
    name: 'Ada',
    picture: 'https://pics.example/ada',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
  };

  it('shows who the person is and nothing internal', () => {
    expect(account.userResource(person)).toEqual({
      email: 'ada@example.com',
      name: 'Ada',
      picture: 'https://pics.example/ada',
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('leaves out a name and picture Google did not share', () => {
    expect(
      account.userResource({ ...person, name: null, picture: null }),
    ).toEqual({
      email: 'ada@example.com',
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('mcpUrl', () => {
  it('puts the MCP path on the origin it is served from', () => {
    expect(account.mcpUrl('https://plumbline.example')).toBe(
      'https://plumbline.example/mcp',
    );
  });

  it('does not double the slash when the origin ends with one', () => {
    expect(account.mcpUrl('http://localhost:3737/')).toBe(
      'http://localhost:3737/mcp',
    );
  });
});

describe('connectedAppResource', () => {
  const stored = {
    id: 'k1',
    name: 'Claude',
    scopes: ['checks:read'],
    uri: 'https://claude.ai/about',
    logo: 'https://claude.ai/logo.png',
    connectedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  it('renames the members to the wire form', () => {
    expect(account.connectedAppResource(stored)).toEqual({
      id: 'k1',
      name: 'Claude',
      scopes: ['checks:read'],
      installs: 1,
      uri: 'https://claude.ai/about',
      domain: 'claude.ai',
      logo_uri: 'https://claude.ai/logo.png',
      connected_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('leaves the address and domain out for an app that publishes none', () => {
    const resource = account.connectedAppResource({ ...stored, uri: null });
    expect(resource).not.toHaveProperty('uri');
    expect(resource).not.toHaveProperty('domain');
  });

  it('leaves logo_uri out for an app with no picture', () => {
    expect(
      account.connectedAppResource({ ...stored, logo: null }),
    ).not.toHaveProperty('logo_uri');
  });
});

/** A client whose `fetch` answers with `answer` and notes what it was asked. */
function clientAnswering(answer: () => Response, asked: string[] = []) {
  return new ClientMetadataClient(async (input) => {
    asked.push(input instanceof Request ? input.url : String(input));
    return answer();
  });
}

describe('fetchResource', () => {
  it('fetches a document from a public https address', async () => {
    const asked: string[] = [];
    const response = await clientAnswering(
      () => new Response('{"client_id":"x"}', { status: 200 }),
      asked,
    ).fetchResource('https://app.example.com/client.json');
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('{"client_id":"x"}');
    expect(asked).toEqual(['https://app.example.com/client.json']);
  });

  it.each([
    ['an http address', 'http://app.example.com/client.json'],
    ['an IP address', 'https://203.0.113.9/client.json'],
    ['a name on this machine', 'https://localhost/client.json'],
  ])('refuses %s without asking anyone', async (_label, address) => {
    const asked: string[] = [];
    const response = await clientAnswering(
      () => new Response('x'),
      asked,
    ).fetchResource(address);
    expect(response.status).toBe(400);
    expect(asked).toEqual([]);
  });

  it('cuts off a document that is too large', async () => {
    const response = await clientAnswering(
      () => new Response('x'.repeat(70_000)),
    ).fetchResource('https://app.example.com/client.json');
    expect(response.status).toBe(502);
  });
});
