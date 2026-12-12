import { describe, expect, it } from '@jest/globals';

import { LegacyPaths } from '@/domain/modules/identity/legacy-paths';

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
