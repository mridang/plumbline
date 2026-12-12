import { describe, expect, it } from '@jest/globals';
import {
  ConnectedAppAccess,
  LegacyPaths,
  ReturnPathPolicy,
  SignInCallback,
} from '@/domain/modules/identity/model';

const connectedAppAccess = new ConnectedAppAccess();

describe('accessLabel', () => {
  it('says an app with the write scope can edit', () => {
    expect(
      connectedAppAccess.accessLabel(['checks:read', 'checks:write']),
    ).toBe('Can edit');
  });

  it('says an app with only the read scope is read only', () => {
    expect(connectedAppAccess.accessLabel(['checks:read'])).toBe('Read only');
  });

  it('says how many installs there are when there is more than one', () => {
    expect(connectedAppAccess.accessLabel(['checks:write'], 2)).toBe(
      'Can edit (2 installs)',
    );
    expect(connectedAppAccess.accessLabel(['checks:read'], 3)).toBe(
      'Read only (3 installs)',
    );
    expect(connectedAppAccess.accessLabel(['checks:write'], 1)).toBe(
      'Can edit',
    );
  });

  it('treats an app with no scopes as read only', () => {
    expect(connectedAppAccess.accessLabel([])).toBe('Read only');
  });
});

const legacyPaths = new LegacyPaths();

describe('retarget', () => {
  it('addresses the request to the same path under Better Auth, keeping the query', () => {
    const target = legacyPaths.retarget(
      new Request('https://plumbline.apps.mrida.ng/oauth/authorize?state=abc'),
      '/oauth2/authorize',
    );
    expect(target.url).toBe(
      'https://plumbline.apps.mrida.ng/api/auth/oauth2/authorize?state=abc',
    );
  });

  it('keeps the method, headers and body of the request', async () => {
    const target = legacyPaths.retarget(
      new Request('https://plumbline.apps.mrida.ng/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=r1',
      }),
      '/oauth2/token',
    );
    expect(target.method).toBe('POST');
    expect(target.headers.get('content-type')).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(await target.text()).toBe(
      'grant_type=refresh_token&refresh_token=r1',
    );
  });
});

describe('legacyPreflight', () => {
  it('answers 204 with the CORS headers and no body', async () => {
    const res = legacyPaths.legacyPreflight();
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(res.headers.get('access-control-allow-methods')).toBe(
      'GET, POST, OPTIONS',
    );
    expect(await res.text()).toBe('');
  });
});

const policy = new ReturnPathPolicy();

describe('ReturnPathPolicy.sanitise', () => {
  it('allows a path on this site, with its query', () => {
    expect(policy.sanitise('/oauth/authorize?client_id=x&state=y')).toBe(
      '/oauth/authorize?client_id=x&state=y',
    );
    expect(policy.sanitise('/app')).toBe('/app');
  });

  it('refuses anything that could leave the site', () => {
    expect(policy.sanitise('https://evil.example')).toBeUndefined();
    expect(policy.sanitise('//evil.example')).toBeUndefined();
    expect(policy.sanitise(String.raw`/\evil.example`)).toBeUndefined();
    expect(
      policy.sanitise(['javascript', 'alert(1)'].join(':')),
    ).toBeUndefined();
  });

  it('refuses control characters and empty values', () => {
    expect(policy.sanitise('/a\nb')).toBeUndefined();
    expect(policy.sanitise('')).toBeUndefined();
    expect(policy.sanitise(null)).toBeUndefined();

    expect(policy.sanitise()).toBeUndefined();
  });
});

const signInCallback = new SignInCallback();

describe('callbackRequest', () => {
  it('sends a Google callback to Better Auth’s Google callback, keeping the query', () => {
    const request = new Request(
      'https://plumbline.test/auth/callback?code=c1&state=s1',
    );
    expect(
      new URL(signInCallback.callbackRequest(request, 'google').url).pathname,
    ).toBe('/api/auth/callback/google');
    expect(
      new URL(signInCallback.callbackRequest(request, 'google').url).search,
    ).toBe('?code=c1&state=s1');
  });

  it('sends a GitHub callback to Better Auth’s GitHub callback, keeping the cookies', () => {
    const request = new Request(
      'https://plumbline.test/auth/github/callback?code=c2&state=s2',
      { headers: { cookie: 'better-auth.state=abc' } },
    );
    const rewritten = signInCallback.callbackRequest(request, 'github');
    expect(new URL(rewritten.url).pathname).toBe('/api/auth/callback/github');
    expect(rewritten.headers.get('cookie')).toBe('better-auth.state=abc');
  });
});
