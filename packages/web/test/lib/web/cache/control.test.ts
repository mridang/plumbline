import { describe, expect, it } from '@jest/globals';

import { PageCacheControl } from '@/lib/web/cache/control';

const RARELY_CHANGING: ReadonlySet<string> = new Set(['/icon.svg']);

const at = (pathname: string) => new Request(`https://app.test${pathname}`);
const html = (headers: Record<string, string> = {}) =>
  new Response('<p>hi</p>', {
    headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
  });

const control = new PageCacheControl({
  rules: { '/shared': 'public, max-age=60' },
  rarelyChanging: RARELY_CHANGING,
  uncachedPrefixes: ['/api/', '/oauth/'],
});

describe('PageCacheControl.apply — the small files that rarely change', () => {
  it('lets a browser keep each of them for a day', () => {
    for (const pathname of RARELY_CHANGING) {
      const out = control.apply(at(pathname), new Response('x'));
      expect(out.headers.get('cache-control')).toBe(
        'public, max-age=86400, stale-while-revalidate=604800',
      );
    }
  });
});

describe('PageCacheControl.apply — pages', () => {
  it('lets personal pages be restored by the back button but never shared', () => {
    const out = control.apply(
      at('/some/page/abc'),
      html({
        'Cache-Control':
          'private, no-cache, no-store, max-age=0, must-revalidate',
      }),
    );
    expect(out.headers.get('Cache-Control')).toBe('private, no-cache');
  });

  it('leaves the cache rules of the API and the sign-in pages alone', () => {
    const api = control.apply(
      at('/api/things'),
      new Response('{}', {
        headers: {
          'content-type': 'application/json',
          'Cache-Control': 'private, max-age=0',
        },
      }),
    );
    expect(api.headers.get('Cache-Control')).toBe('private, max-age=0');
    const consent = control.apply(
      at('/oauth/authorize'),
      html({ 'Cache-Control': 'no-store' }),
    );
    expect(consent.headers.get('Cache-Control')).toBe('no-store');
  });

  it('leaves the cache rule of any other file as the response set it', () => {
    const out = control.apply(
      at('/some/file.bin'),
      new Response('x', { headers: { 'Cache-Control': 'max-age=5' } }),
    );
    expect(out.headers.get('Cache-Control')).toBe('max-age=5');
  });

  it('keeps the body, the status and the other headers', async () => {
    const out = control.apply(at('/some/page'), html({ 'X-Keep': '1' }));
    expect(out.status).toBe(200);
    expect(out.headers.get('X-Keep')).toBe('1');
    expect(await out.text()).toBe('<p>hi</p>');
  });

  it('leaves an upgrade untouched', () => {
    const upgrade = new Response(null);
    Reflect.defineProperty(upgrade, 'status', { value: 101 });
    expect(control.apply(at('/'), upgrade)).toBe(upgrade);
  });
});

describe('PageCacheControl.apply — the app’s own rules', () => {
  it('uses an app’s rule for its path, and the default elsewhere', () => {
    const ruled = control.apply(at('/shared'), html());
    const other = control.apply(at('/other'), html());
    expect(ruled.headers.get('cache-control')).toBe('public, max-age=60');
    expect(other.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('does not mistake an inherited property for a rule', () => {
    const out = control.apply(at('/toString'), html());
    expect(out.headers.get('cache-control')).toBe('private, no-cache');
  });

  it('keeps pages private when it was given no rules at all', () => {
    const bare = new PageCacheControl();
    expect(bare.apply(at('/x'), html()).headers.get('cache-control')).toBe(
      'private, no-cache',
    );
  });
});
