import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

import { packageDirectorySync } from 'package-directory';
import { appAssets } from '@/domain/shell/http/worker-server';
import {
  APP_CACHE_CONTROL,
  APP_EDGE_CACHE,
  APP_SECURITY,
  APPROVAL_PATH,
} from '@/domain/shell/http/protections';
import {
  CACHED_QUERY_PARAMS,
  EDGE_CACHED_PAGES,
  EDGE_TTL_SECONDS,
  OPEN_FILES,
  PAGE_CACHE_RULES,
  PUBLIC_PAGES,
  RARELY_CHANGING,
} from '@/domain/shell/http/site';
import { SECURITY_HEADERS } from '@/lib/web';

const PACKAGE = packageDirectorySync({ cwd: import.meta.dirname })!;

const at = (pathname: string) => new Request(`https://app.test${pathname}`);
const get = at;
const html = () =>
  new Response('<p>hi</p>', { headers: { 'content-type': 'text/html' } });
const protect = (pathname: string) =>
  APP_CACHE_CONTROL.apply(
    at(pathname),
    APP_SECURITY.decorate(at(pathname), html()),
  );

describe('the app’s protections', () => {
  it('sends reports to the address the report route listens on', () => {
    expect(APP_SECURITY.begin(at('/')).policy).toContain('/csp/reports');
    expect(protect('/').headers.get('reporting-endpoints')).toBe(
      'csp-endpoint="/csp/reports"',
    );
  });

  it('keeps crawlers out of every page but the public ones', () => {
    for (const route of ['/some/page', '/api/things', APPROVAL_PATH]) {
      expect(protect(route).headers.get('x-robots-tag')).toBe(
        'noindex, nofollow',
      );
    }
    for (const route of PUBLIC_PAGES) {
      expect(protect(route).headers.get('x-robots-tag')).toBeNull();
    }
  });

  it('opens the files other sites load on purpose, and lets browsers keep the small ones for a day', () => {
    for (const route of RARELY_CHANGING) {
      const out = protect(route);
      expect(out.headers.get('cross-origin-resource-policy')).toBe(
        'cross-origin',
      );
      expect(out.headers.get('x-robots-tag')).toBeNull();
      expect(OPEN_FILES.test(route)).toBe(true);
      expect(out.headers.get('cache-control')).toBe(
        'public, max-age=86400, stale-while-revalidate=604800',
      );
    }
  });

  it('gives each of the app’s own page cache rules exactly that rule', () => {
    for (const [pathname, rule] of Object.entries(PAGE_CACHE_RULES)) {
      expect(protect(pathname).headers.get('cache-control')).toBe(rule);
    }
  });

  it('lets the approval screen’s popup keep its link to the window that opened it', () => {
    expect(
      protect(APPROVAL_PATH).headers.get('cross-origin-opener-policy'),
    ).toBe('unsafe-none');
    expect(
      protect('/some/page').headers.get('cross-origin-opener-policy'),
    ).toBe('same-origin');
  });

  it('gives the approval screen a policy with no form-action, and every other page one with it', () => {
    const approval = APP_SECURITY.begin(at(APPROVAL_PATH)).policy;
    const other = APP_SECURITY.begin(at('/some/page')).policy;
    expect(approval).not.toContain('form-action');
    expect(other).toContain("form-action 'self'");
  });
});

describe('public/_headers', () => {
  it('gives static files the same security headers as the Worker gives pages', async () => {
    const file = await readFile(path.join(PACKAGE, 'public/_headers'), 'utf8');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(file).toContain(`${name}: ${value}`);
    }
  });

  it('gives static files the default resource policy the Worker gives pages', async () => {
    const file = await readFile(path.join(PACKAGE, 'public/_headers'), 'utf8');
    expect(file).toContain(
      `Cross-Origin-Resource-Policy: ${protect('/some/file').headers.get('cross-origin-resource-policy')}`,
    );
  });
});

describe('the files the Worker serves from the asset store', () => {
  const fetched: string[] = [];
  const env = {
    ASSETS: {
      fetch: async (request: Request) => {
        fetched.push(request.url);
        return new Response('x', {
          headers: { 'Cache-Control': 'max-age=0, must-revalidate' },
        });
      },
    },
  };

  it.each([
    ['/icons/a.png', 'public, max-age=86400', 'cross-origin'],
    ['/screenshots/a.png', 'public, max-age=86400', 'cross-origin'],
    ['/sw.js', 'no-cache', 'same-site'],
  ])('%s gets the rule of public/_headers', async (route, cache, policy) => {
    const res = await appAssets().answer(get(route), env);
    expect(res?.headers.get('cache-control')).toBe(cache);
    expect(res?.headers.get('cross-origin-resource-policy')).toBe(policy);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(res?.headers.get(name)).toBe(value);
    }
    expect(fetched).toContain(`https://app.test${route}`);
  });

  it('leaves every other path to the platform and the app', async () => {
    expect(
      await appAssets().answer(get('/_next/static/a.js'), env),
    ).toBeUndefined();
  });
});

describe('the app’s edge cache settings', () => {
  it('keeps only pages it also accepts, with a positive lifetime', () => {
    for (const page of EDGE_CACHED_PAGES) {
      expect(page.startsWith('/')).toBe(true);
      expect(page.includes('?')).toBe(false);
    }
    expect(EDGE_TTL_SECONDS).toBeGreaterThan(0);
  });

  it('accepts a request that carries one of its own names, and refuses one that does not', () => {
    const [page] = [...EDGE_CACHED_PAGES];
    expect(page).toBeDefined();
    expect(APP_EDGE_CACHE.isCacheable(get(`${page}?zz-unknown=1`))).toBe(false);
    const [name] = [...CACHED_QUERY_PARAMS];
    const query = name ? `?${name}=1` : '';
    expect(APP_EDGE_CACHE.isCacheable(get(`${page}${query}`))).toBe(true);
    if (name === undefined) {
      expect(APP_EDGE_CACHE.isCacheable(get(`${page}?x=1`))).toBe(false);
    }
  });

  it('refuses to answer a static file when the ASSETS binding is missing', async () => {
    await expect(appAssets().answer(get('/sw.js'), {})).rejects.toThrow(
      'the ASSETS binding is missing',
    );
  });
});
