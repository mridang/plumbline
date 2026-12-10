import { describe, expect, it } from '@jest/globals';

import { StaticAssets } from '@/lib/web/assets';

const SECURITY = { 'X-Content-Type-Options': 'nosniff' };

/** Assets backed by a real function that answers 200 for `/icons/a.png` and 404 otherwise. */
const assets = new StaticAssets<object>(
  {
    fetcher: async (request) =>
      new URL(request.url).pathname === '/icons/a.png'
        ? new Response('png', {
            headers: {
              'Cache-Control': 'max-age=0',
              'Content-Type': 'image/png',
            },
          })
        : new Response('missing', { status: 404 }),
    rules: [
      {
        pattern: '/icons/*',
        cacheControl: 'public, max-age=86400',
        crossOriginResourcePolicy: 'cross-origin',
      },
      { pattern: '/sw.js', cacheControl: 'no-cache' },
    ],
  },
  { securityHeaders: SECURITY, defaultResourcePolicy: 'same-site' },
);

const req = (path: string, method = 'GET') =>
  new Request(`https://app.test${path}`, { method });

describe('StaticAssets.answer', () => {
  it('serves a file under a folder rule with its cache, policy and the security headers', async () => {
    const res = await assets.answer(req('/icons/a.png'), {});
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe('png');
    expect(res?.headers.get('cache-control')).toBe('public, max-age=86400');
    expect(res?.headers.get('cross-origin-resource-policy')).toBe(
      'cross-origin',
    );
    expect(res?.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res?.headers.get('content-type')).toBe('image/png');
  });

  it('uses the default resource policy when the rule names none', async () => {
    const res = await assets.answer(req('/sw.js'), {});
    expect(res?.headers.get('cross-origin-resource-policy')).toBe('same-site');
  });

  it('does not let a missing file be cached under the rule', async () => {
    const res = await assets.answer(req('/icons/none.png'), {});
    expect(res?.status).toBe(404);
    expect(res?.headers.get('cache-control')).toBeNull();
    expect(res?.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('answers HEAD, and ignores other methods and other paths', async () => {
    const head = await assets.answer(req('/icons/a.png', 'HEAD'), {});
    expect(head?.status).toBe(200);
    expect(
      await assets.answer(req('/icons/a.png', 'POST'), {}),
    ).toBeUndefined();
    expect(await assets.answer(req('/iconsx/a.png'), {})).toBeUndefined();
    expect(await assets.answer(req('/sw.js/x'), {})).toBeUndefined();
  });
});
