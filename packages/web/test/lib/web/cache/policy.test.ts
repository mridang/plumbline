import { describe, expect, it } from '@jest/globals';

import { EdgeCachePolicy } from '@/lib/web/cache/policy';
import { vector } from '../../../helpers/data.js';

/** The pages these tests let the edge keep a copy of. */
const pages: ReadonlySet<string> = new Set(['/', '/privacy']);

/** The query names these tests let a kept page carry. */
const allowed: ReadonlySet<string> = new Set(['alpha', 'beta']);

const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://app.test${path}`, { headers });

/** How long these tests let the edge keep a copy, in seconds. */
const TTL_SECONDS = 1800;

/** A policy for a site with a session cookie and a name, over the given pages and query names. */
function policy(
  keptPages: ReadonlySet<string>,
  sessionCookie: string | undefined,
  queryParams: ReadonlySet<string>,
): EdgeCachePolicy {
  return new EdgeCachePolicy({
    pages: keptPages,
    queryParams,
    ttlSeconds: TTL_SECONDS,
    sessionCookie,
    siteName: 'Plumbline',
  });
}

/** `EdgeCachePolicy.isCacheable`, with the policy's settings given as these tests write them. */
function isEdgeCacheable(
  request: Request,
  keptPages: ReadonlySet<string> = pages,
  sessionCookie?: string,
  queryParams: ReadonlySet<string> = new Set(),
): boolean {
  return policy(keptPages, sessionCookie, queryParams).isCacheable(request);
}

/** `EdgeCachePolicy.keyFor`, with the allowed names as these tests write them. */
function edgeCacheKey(
  request: Request,
  version: string,
  queryParams: ReadonlySet<string> = new Set(),
): Request {
  return policy(pages, undefined, queryParams).keyFor(request, version);
}

/** `EdgeCachePolicy.storableCopy` for a site that keeps the test pages. */
const copyOf = (response: Response): Response | null =>
  policy(pages, undefined, new Set()).storableCopy(response);

describe('EdgeCachePolicy.isCacheable', () => {
  it('keeps the public pages for signed-out visitors', () => {
    expect(isEdgeCacheable(get('/'), pages, 'app_session')).toBe(true);
    expect(isEdgeCacheable(get('/privacy'), pages, 'app_session')).toBe(true);
  });

  it('never serves a copy to someone with a session cookie', () => {
    expect(
      isEdgeCacheable(
        get('/', { cookie: 'a=b; app_session=abc' }),
        pages,
        'app_session',
      ),
    ).toBe(false);
  });

  it('keeps a page for everyone in an app that has no sign-in', () => {
    expect(
      isEdgeCacheable(get('/', { cookie: 'app_session=abc' }), pages),
    ).toBe(true);
  });

  it('ignores other cookies', () => {
    expect(
      isEdgeCacheable(get('/', { cookie: 'theme=dark' }), pages, 'app_session'),
    ).toBe(true);
  });

  it('leaves personal pages, queries, other methods and authorised calls alone', () => {
    expect(isEdgeCacheable(get('/app'), pages, 'app_session')).toBe(false);
    expect(isEdgeCacheable(get('/recipe/abc'), pages, 'app_session')).toBe(
      false,
    );
    expect(isEdgeCacheable(get('/?source=pwa'), pages, 'app_session')).toBe(
      false,
    );
    expect(
      isEdgeCacheable(
        get('/', { authorization: 'Bearer x' }),
        pages,
        'app_session',
      ),
    ).toBe(false);
    expect(
      isEdgeCacheable(
        new Request('https://app.test/', { method: 'POST' }),
        pages,
        'app_session',
      ),
    ).toBe(false);
  });
});

describe('EdgeCachePolicy.isCacheable - the query string', () => {
  const ok = (path: string, names: ReadonlySet<string> = allowed) =>
    isEdgeCacheable(get(path), pages, 'app_session', names);

  it('accepts a query made only of allowed names', () => {
    expect(ok('/?alpha=1')).toBe(true);
    expect(ok('/?beta=x&alpha=y')).toBe(true);
    expect(ok('/?alpha=')).toBe(true);
  });

  it('refuses a name that is not allowed, even beside allowed ones', () => {
    expect(ok('/?gamma=1')).toBe(false);
    expect(ok('/?alpha=1&gamma=1')).toBe(false);
  });

  it('refuses every query when no names are allowed', () => {
    expect(ok('/?alpha=1', new Set())).toBe(false);
    expect(ok('/', new Set())).toBe(true);
  });

  it('refuses a name given twice and a value over 64 characters', () => {
    expect(ok('/?alpha=1&alpha=2')).toBe(false);
    expect(ok(`/?alpha=${'a'.repeat(64)}`)).toBe(true);
    expect(ok(`/?alpha=${'a'.repeat(65)}`)).toBe(false);
  });

  it('refuses more than eight parameters', () => {
    const many = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
    expect(ok('/?a=1&b=1&c=1&d=1&e=1&f=1&g=1&h=1', many)).toBe(true);
    expect(ok('/?a=1&b=1&c=1&d=1&e=1&f=1&g=1&h=1&i=1', many)).toBe(false);
  });

  it('never keeps what a developer sees on their own machine', () => {
    for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) {
      expect(
        isEdgeCacheable(
          new Request(`http://${host}/?alpha=1`),
          pages,
          'app_session',
          allowed,
        ),
      ).toBe(false);
    }
  });

  it('never keeps a page that `wrangler dev` addressed by its route but was asked for on localhost', () => {
    for (const host of ['localhost:3000', '127.0.0.1:8787', '[::1]:3000']) {
      expect(
        isEdgeCacheable(
          get('/?alpha=1', { host }),
          pages,
          'app_session',
          allowed,
        ),
      ).toBe(false);
    }
    expect(
      isEdgeCacheable(
        get('/?alpha=1', { host: 'app.test' }),
        pages,
        'app_session',
        allowed,
      ),
    ).toBe(true);
  });

  it('never keeps a page for a caller on a loopback address, whatever address it was reached on', () => {
    for (const ip of [
      vector('ip__1'),
      vector('ip127_0_0_1'),
      vector('ip__ffff_127_0_0_1'),
    ]) {
      expect(
        isEdgeCacheable(
          get('/?alpha=1', { 'cf-connecting-ip': ip }),
          pages,
          'app_session',
          allowed,
        ),
      ).toBe(false);
    }
    expect(
      isEdgeCacheable(
        get('/?alpha=1', { 'cf-connecting-ip': '203.0.113.7' }),
        pages,
        'app_session',
        allowed,
      ),
    ).toBe(true);
  });

  it('still refuses a session cookie on a page with a query', () => {
    expect(
      isEdgeCacheable(
        get('/?alpha=1', { cookie: 'app_session=abc' }),
        pages,
        'app_session',
        allowed,
      ),
    ).toBe(false);
  });
});

describe('EdgeCachePolicy.keyFor', () => {
  it('differs by release, so a deploy never serves old HTML', () => {
    const a = edgeCacheKey(get('/'), 'v1').url;
    const b = edgeCacheKey(get('/'), 'v2').url;
    expect(a).not.toBe(b);
  });

  it('lives on a lower-case internal host, whatever the name looks like on screen', () => {
    expect(edgeCacheKey(get('/'), 'v1').url).toMatch(
      new RegExp(
        String.raw`^https://edge\.${'Plumbline'.toLowerCase()}\.invalid/`,
        'u',
      ),
    );
  });

  it('has the release id in it', () => {
    expect(edgeCacheKey(get('/'), 'rel-9').url).toContain('rel-9');
  });

  it('does not depend on the order of the parameters', () => {
    expect(edgeCacheKey(get('/?beta=2&alpha=1'), 'v1', allowed).url).toBe(
      edgeCacheKey(get('/?alpha=1&beta=2'), 'v1', allowed).url,
    );
  });

  it('differs by parameter value and from the page with no query', () => {
    const plain = edgeCacheKey(get('/'), 'v1', allowed).url;
    const one = edgeCacheKey(get('/?alpha=1'), 'v1', allowed).url;
    const two = edgeCacheKey(get('/?alpha=2'), 'v1', allowed).url;
    expect(new Set([plain, one, two]).size).toBe(3);
  });

  it('differs by page and ignores the host', () => {
    expect(edgeCacheKey(get('/'), 'v1').url).not.toBe(
      edgeCacheKey(get('/privacy'), 'v1').url,
    );
  });
});

describe('EdgeCachePolicy.storableCopy', () => {
  const html = (init: ResponseInit = {}) =>
    new Response('<p>hi</p>', {
      headers: { 'content-type': 'text/html; charset=utf-8' },
      ...init,
    });

  it('marks a good page public for the edge and leaves the original intact', async () => {
    const original = html();
    const copy = copyOf(original)!;
    expect(copy.headers.get('cache-control')).toBe(
      `public, max-age=${TTL_SECONDS}`,
    );
    expect(await copy.text()).toBe('<p>hi</p>');
    expect(await original.text()).toBe('<p>hi</p>');
  });

  it('keeps a feed as well as a page', () => {
    const feed = new Response('<rss/>', {
      headers: { 'content-type': 'application/rss+xml; charset=utf-8' },
    });
    expect(copyOf(feed)).not.toBeNull();
  });

  it('keeps nothing that is not a plain successful page', () => {
    expect(copyOf(html({ status: 404 }))).toBeNull();
    expect(copyOf(html({ status: 307 }))).toBeNull();
    expect(
      copyOf(
        new Response('x', { headers: { 'content-type': 'application/json' } }),
      ),
    ).toBeNull();
  });

  it('never keeps a response that sets a cookie', () => {
    const response = html();
    response.headers.append('set-cookie', 'app_session=abc');
    expect(copyOf(response)).toBeNull();
  });
});

describe('the query a kept page may carry', () => {
  const edge = policy(pages, undefined, allowed);
  const query = (search: string) =>
    edge.allowedQuery(new URL(`https://app.test/?${search}`));

  it('keeps the allowed names, sorted by name', () => {
    expect(query('beta=2&alpha=1')?.toString()).toBe('alpha=1&beta=2');
  });

  it('refuses a name that is not allowed', () => {
    expect(query('gamma=1')).toBeNull();
  });

  it('refuses a name given twice', () => {
    expect(query('alpha=1&alpha=2')).toBeNull();
  });

  it('refuses a value over the length limit', () => {
    expect(query(`alpha=${'x'.repeat(1000)}`)).toBeNull();
  });

  it('refuses more parameters than the limit allows', () => {
    expect(
      query(
        'alpha=1&beta=2&alpha=3&beta=4&alpha=5&beta=6&alpha=7&beta=8&alpha=9&beta=10&alpha=11&beta=12&alpha=13&beta=14&alpha=15&beta=16&alpha=17&beta=18&alpha=19&beta=20&alpha=21&beta=22&alpha=23&beta=24&alpha=25&beta=26&alpha=27&beta=28&alpha=29&beta=30&alpha=31&beta=32&alpha=33&beta=34&alpha=35&beta=36&alpha=37&beta=38&alpha=39&beta=40&alpha=41&beta=42&alpha=43&beta=44',
      ),
    ).toBeNull();
  });
});
