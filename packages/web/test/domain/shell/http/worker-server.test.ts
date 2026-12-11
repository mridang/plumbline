import { describe, expect, it } from '@jest/globals';

import { ContentSecurityPolicy, EdgeCachePolicy } from '@/lib/web';

const tracing = installFakeTracing();
const { WorkerServer } = await import('@/domain/shell/http/worker-server');
const { serverTiming } = await import('@/lib/web/shell');
const nonceOf = ContentSecurityPolicy.nonceOf;
import {
  CACHED_QUERY_PARAMS,
  EDGE_CACHED_PAGES,
} from '@/domain/shell/http/site';
import { EdgeLimiter, GenericRequestClasses } from '@/lib/cloudflare';
import { installFakeTracing } from '../../../helpers/tracing';
import { GENERIC_PATHS } from '../../../helpers/edge-limits';
import { double } from '../../../helpers/double';
import type { EdgeLimits } from '@/lib/cloudflare';
import type {
  ServeApp,
  ServeDeps,
  ServeEnv,
} from '@/domain/shell/http/worker-server';

/** What these tests hand `serve`: the limits, pages and query names written out, in place of the objects built from them. */
type TestDeps = Omit<ServeDeps, 'limiter' | 'edgeCache'> & {
  readonly limits?: EdgeLimits;
  readonly pages?: ReadonlySet<string>;
  readonly queryParams?: ReadonlySet<string>;
};

/** `serve`, with the limits, pages and query names given as these tests write them. */
async function serve(
  request: Request,
  env: ServeEnv,
  ctx: ExecutionContext,
  deps: TestDeps,
): Promise<Response> {
  const {
    limits: counted = limits,
    pages: kept = EDGE_CACHED_PAGES,
    queryParams: allowed = CACHED_QUERY_PARAMS,
    ...rest
  } = deps;
  return new WorkerServer({
    ...rest,
    limiter: new EdgeLimiter({ limits: counted }),
    edgeCache: new EdgeCachePolicy({
      pages: kept,
      queryParams: allowed,
      ttlSeconds: 1800,
      sessionCookie: counted.sessionCookie,
      siteName: 'Plumbline',
    }),
  }).handle(request, env, ctx);
}

/** Matches uuid format. */
const UUID_FORMAT = /^[0-9a-f-]{36}$/u;

/** Matches full server timing. */
const FULL_SERVER_TIMING =
  /^total;dur=\d+(\.\d)?, edge;desc="skip", app;dur=\d+(\.\d)?$/u;

/** Matches total timing prefix. */
const TOTAL_TIMING_PREFIX = /^total;dur=/u;

/** Matches db and total timing. */
const DB_AND_TOTAL_TIMING = /^db;dur=3, total;/u;

/** What is rate limited in these tests: the classes every app has, with sessions in `app_session`. */
const limits = new GenericRequestClasses({
  ...GENERIC_PATHS,
  staticPrefixes: ['/_next/'],
  discoveryPaths: new Set(['/robots.txt', '/sitemap.xml']),
  reportPath: '/csp/reports',
}).limits('app_session');
/** The one page these tests let the edge keep a copy of. */
const pages: ReadonlySet<string> = new Set(['/']);
/** The query names these tests let a kept page carry. */
const queryParams: ReadonlySet<string> = new Set(['alpha', 'beta']);
/** A rate limit binding that refuses everyone, and counts how often it was asked. */
function refusing() {
  const binding = {
    asked: 0,
    limit: async () => {
      binding.asked += 1;
      return { success: false };
    },
  };
  return binding;
}

/** A cache that keeps responses in memory, keyed by URL. */
function memoryCache(): Cache & { readonly stored: Map<string, Response> } {
  const stored = new Map<string, Response>();

  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Cache & { readonly stored: Map<string, Response>; }, which the values it was built from or the checks around it establish
  return {
    stored,
    match: async (request: RequestInfo | URL) =>
      stored
        .get(request instanceof Request ? request.url : String(request))
        ?.clone(),
    put: async (request: RequestInfo | URL, response: Response) => {
      stored.set(
        request instanceof Request ? request.url : String(request),
        response,
      );
    },
  } as unknown as Cache & { readonly stored: Map<string, Response> };
}

const ctx = () => {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    context: double<ExecutionContext>({
      waitUntil: (promise: Promise<unknown>) => {
        pending.push(promise);
      },
      passThroughOnException: () => {},
    }),
  };
};

/** An app that answers every request with the given response factory and remembers what it was sent. */
function appAnswering(make: (request: Request) => Response): ServeApp & {
  readonly seen: Request[];
} {
  const seen: Request[] = [];
  return {
    seen,
    fetch: (request) => {
      seen.push(request);
      return make(request);
    },
  };
}

const html = () =>
  new Response('<p>hi</p>', { headers: { 'content-type': 'text/html' } });

const page = (body: string, nonce: string) =>
  new Response(`<html><script nonce="${nonce}">${body}</script></html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });

const get = (pathname = '/app', headers: Record<string, string> = {}) =>
  new Request(`https://app.test${pathname}`, { headers });

describe('WorkerServer', () => {
  it('passes the policy and its nonce to the app, and puts the policy on an HTML response', async () => {
    const app = appAnswering(html);
    const response = await serve(get(), {}, ctx().context, {
      app,
      limits,
    });
    const csp = response.headers.get('content-security-policy') ?? '';
    const nonce = nonceOf(csp);
    expect(nonce).toBeDefined();
    expect(app.seen[0]?.headers.get('x-nonce')).toBe(nonce);
    expect(app.seen[0]?.headers.get('content-security-policy')).toBe(csp);
  });

  it('sends only the enforced policy, never a report-only one', async () => {
    const response = await serve(get(), {}, ctx().context, {
      app: appAnswering(html),
      limits,
    });
    expect(response.headers.has('content-security-policy')).toBe(true);
    expect(response.headers.has('content-security-policy-report-only')).toBe(
      false,
    );
  });

  it('uses a new nonce for every request', async () => {
    const app = appAnswering(html);
    const { context } = ctx();
    await serve(get(), {}, context, { app, limits });
    await serve(get(), {}, context, { app, limits });
    expect(app.seen[0]?.headers.get('x-nonce')).not.toBe(
      app.seen[1]?.headers.get('x-nonce'),
    );
  });

  it('replaces a policy or nonce the caller sent instead of forwarding it', async () => {
    const app = appAnswering(html);
    await serve(
      get('/app', {
        'x-nonce': 'attacker',
        'content-security-policy': "script-src 'nonce-attacker'",
      }),
      {},
      ctx().context,
      { app, limits },
    );
    expect(app.seen[0]?.headers.get('x-nonce')).not.toBe('attacker');
    expect(app.seen[0]?.headers.get('content-security-policy')).not.toContain(
      'attacker',
    );
  });

  it('leaves a policy the app set itself alone, and adds none to a response that is not HTML', async () => {
    const own = appAnswering(
      () =>
        new Response('x', {
          headers: {
            'content-type': 'text/html',
            'content-security-policy': 'default-src none',
          },
        }),
    );
    const json = appAnswering(() => Response.json({ a: 1 }));
    const { context } = ctx();
    const a = await serve(get(), {}, context, { app: own, limits });
    expect(a.headers.get('content-security-policy')).toBe('default-src none');
    const b = await serve(get('/api/x'), {}, context, {
      app: json,
      limits,
    });
    const policy = b.headers.get('content-security-policy');
    expect(policy).toContain('frame-ancestors');
    expect(policy).not.toContain('nonce-');
  });

  it('gives the approval screen the policy that forbids framing and omits form-action', async () => {
    const response = await serve(
      get('/oauth/authorize?x=1'),
      {},
      ctx().context,
      { app: appAnswering(html), limits },
    );
    const csp = response.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('form-action');
  });

  it('adds the site’s security headers to every answer', async () => {
    const response = await serve(get('/health'), {}, ctx().context, {
      app: appAnswering(() => new Response('{}')),
      limits,
    });
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('strict-transport-security')).toContain(
      'max-age=',
    );
  });
});

describe('WorkerServer — health and documents', () => {
  it('answers /health itself, from the Worker environment, with the site headers and never the app', async () => {
    const app = appAnswering(html);
    const response = await serve(get('/health'), { DB: {} }, ctx().context, {
      app,
      limits,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, db: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(app.seen).toHaveLength(0);
  });

  it('reports a missing database binding in the body, without failing', async () => {
    const response = await serve(get('/health'), {}, ctx().context, {
      app: appAnswering(html),
      limits,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ db: false });
  });

  it.each([
    ['/llms.txt', null],
    ['/security-policy.txt', 'public, max-age=86400'],
  ])(
    'serves %s itself, open to other sites and not marked noindex',
    async (path, cache) => {
      const app = appAnswering(html);
      const response = await serve(get(path), {}, ctx().context, {
        app,
        limits,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('cross-origin-resource-policy')).toBe(
        'cross-origin',
      );
      expect(response.headers.get('cache-control')).toBe(cache);
      expect(response.headers.get('x-robots-tag')).toBeNull();
      expect(app.seen).toHaveLength(0);
    },
  );
});

describe('WorkerServer — flow id', () => {
  it('gives the app and the caller the id the caller sent', async () => {
    const app = appAnswering(html);
    const response = await serve(
      get('/app', { 'x-flow-id': 'abc-123' }),
      {},
      ctx().context,
      { app, limits },
    );
    expect(app.seen[0]?.headers.get('x-flow-id')).toBe('abc-123');
    expect(response.headers.get('x-flow-id')).toBe('abc-123');
  });

  it('makes one up when none was sent, or when it is not a sane id', async () => {
    for (const sent of [undefined, 'has space', 'x'.repeat(129)]) {
      const app = appAnswering(html);
      const response = await serve(
        get('/app', sent === undefined ? {} : { 'x-flow-id': sent }),
        {},
        ctx().context,
        { app, limits },
      );
      const id = response.headers.get('x-flow-id') ?? '';
      expect(id).toMatch(UUID_FORMAT);
      expect(app.seen[0]?.headers.get('x-flow-id')).toBe(id);
    }
  });

  it('is on a refusal too', async () => {
    const response = await serve(
      get('/app', { 'x-flow-id': 'f1' }),
      { site: refusing() },
      ctx().context,
      { app: appAnswering(html), limits },
    );
    expect(response.status).toBe(429);
    expect(response.headers.get('x-flow-id')).toBe('f1');
  });

  it('is put on the error context, for a refusal too', async () => {
    await serve(get('/app', { 'x-flow-id': 'f2' }), {}, ctx().context, {
      app: appAnswering(html),
      limits,
    });
    expect(tracing.attributes['flow.id']).toBe('f2');
    await serve(
      get('/app', { 'x-flow-id': 'f3' }),
      { site: refusing() },
      ctx().context,
      { app: appAnswering(html), limits },
    );
    expect(tracing.attributes['flow.id']).toBe('f3');
  });
});

describe('WorkerServer — rate limits', () => {
  it('refuses a caller over a limit with a 429 and the site’s headers, before the app is asked', async () => {
    const app = appAnswering(html);
    const response = await serve(
      get('/app'),
      { site: refusing() },
      ctx().context,
      { app, limits },
    );
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(app.seen).toEqual([]);
  });

  it('counts a page that comes from the edge copy, and refuses it just the same', async () => {
    const cache = memoryCache();
    const app = appAnswering(() => page('a', 'n'));
    const { context, pending } = ctx();
    await serve(get('/'), {}, context, { app, cache, limits, pages });
    await Promise.all(pending);
    expect(cache.stored.size).toBe(1);
    const binding = refusing();
    const response = await serve(get('/'), { site: binding }, context, {
      app,
      cache,
      limits,
      pages,
    });
    expect(response.status).toBe(429);
    expect(binding.asked).toBe(1);
    expect(app.seen).toHaveLength(1);
  });

  it('counts a picture, which the app keeps a copy of itself', async () => {
    const app = appAnswering(() => new Response('image'));
    const binding = refusing();
    const response = await serve(
      get('/img?url=https://a.test/p.jpg'),
      { cover: binding },
      ctx().context,
      { app, limits },
    );
    expect(response.status).toBe(429);
    expect(app.seen).toEqual([]);
  });
});

describe('WorkerServer — the edge copy', () => {
  it('stores a public page and answers the next visitor without the app', async () => {
    const cache = memoryCache();
    let renders = 0;
    const app = appAnswering(() => {
      renders += 1;
      return page('a', 'will-be-replaced');
    });
    const { context, pending } = ctx();
    const first = await serve(get('/'), {}, context, {
      app,
      cache,
      limits,
      pages,
    });
    await Promise.all(pending);
    const second = await serve(get('/'), {}, context, {
      app,
      cache,
      limits,
      pages,
    });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(renders).toBe(1);
    expect(await second.text()).toContain('<script');
  });

  it('gives every visit to a kept page a nonce of its own, in the scripts and in the policy', async () => {
    const cache = memoryCache();
    const app = appAnswering((request) =>
      page('a', request.headers.get('x-nonce') ?? 'none'),
    );
    const { context, pending } = ctx();
    const deps = { app, cache, limits, pages };
    const first = await serve(get('/'), {}, context, deps);
    await Promise.all(pending);
    const second = await serve(get('/'), {}, context, deps);
    const third = await serve(get('/'), {}, context, deps);
    const nonces = [first, second, third].map((r) =>
      nonceOf(r.headers.get('content-security-policy') ?? ''),
    );
    expect(new Set(nonces).size).toBe(3);
    for (const response of [second, third]) {
      const nonce = nonceOf(
        response.headers.get('content-security-policy') ?? '',
      );
      expect(await response.text()).toContain(`nonce="${nonce}"`);
    }
  });

  it.each([
    ['a page with a session cookie', { cookie: 'app_session=abc' }, '/'],
    [
      'a page asked for with a bearer token',
      { authorization: 'Bearer x' },
      '/',
    ],
    ['a page with a query name that is not allowed', {}, '/?x=1'],
    ['a page with an allowed name given twice', {}, '/?alpha=1&alpha=2'],
    ['a page that is not public', {}, '/app'],
  ])('does not store %s', async (_label, headers, url) => {
    const cache = memoryCache();
    const { context, pending } = ctx();
    await serve(get(url, headers), {}, context, {
      app: appAnswering(() => page('a', 'n')),
      cache,
      limits,
      pages,
      queryParams,
    });
    await Promise.all(pending);
    expect(cache.stored.size).toBe(0);
  });

  it('does not store a page on a developer’s machine', async () => {
    const cache = memoryCache();
    const { context, pending } = ctx();
    await serve(new Request('http://localhost:3000/'), {}, context, {
      app: appAnswering(() => page('a', 'n')),
      cache,
      limits,
      pages,
    });
    await Promise.all(pending);
    expect(cache.stored.size).toBe(0);
  });

  it('stores a page with allowed parameters once, however they are ordered', async () => {
    const cache = memoryCache();
    const app = appAnswering(() => page('a', 'n'));
    const { context, pending } = ctx();
    const deps = { app, cache, limits, pages, queryParams };
    await serve(get('/?alpha=1&beta=2'), {}, context, deps);
    await Promise.all(pending);
    await serve(get('/?beta=2&alpha=1'), {}, context, deps);
    expect(app.seen).toHaveLength(1);
    expect(cache.stored.size).toBe(1);
    await serve(get('/?alpha=2&beta=2'), {}, context, deps);
    expect(app.seen).toHaveLength(2);
  });

  it('counts a page with a query that comes from the edge copy', async () => {
    const cache = memoryCache();
    const app = appAnswering(() => page('a', 'n'));
    const { context, pending } = ctx();
    const deps = { app, cache, limits, pages, queryParams };
    await serve(get('/?alpha=1'), {}, context, deps);
    await Promise.all(pending);
    const binding = refusing();
    const response = await serve(
      get('/?alpha=1'),
      { site: binding },
      context,
      deps,
    );
    expect(response.status).toBe(429);
    expect(binding.asked).toBe(1);
    expect(app.seen).toHaveLength(1);
  });

  it('does not store a response that sets a cookie or is not a success', async () => {
    for (const make of [
      () =>
        new Response('x', {
          headers: { 'content-type': 'text/html', 'set-cookie': 'a=b' },
        }),
      () =>
        new Response('x', {
          status: 500,
          headers: { 'content-type': 'text/html' },
        }),
    ]) {
      const cache = memoryCache();
      const { context, pending } = ctx();
      await serve(get('/'), {}, context, {
        app: appAnswering(make),
        cache,
        limits,
        pages,
      });
      await Promise.all(pending);
      expect(cache.stored.size).toBe(0);
    }
  });

  it('keys the copy by release, so a deploy never serves old HTML', async () => {
    const cache = memoryCache();
    const app = appAnswering(() => page('a', 'n'));
    const { context, pending } = ctx();
    const deps = { app, cache, limits, pages };
    await serve(get('/'), { CF_VERSION_METADATA: { id: 'v1' } }, context, deps);
    await Promise.all(pending);
    await serve(get('/'), { CF_VERSION_METADATA: { id: 'v2' } }, context, deps);
    expect(app.seen).toHaveLength(2);
  });

  it('runs without an edge cache', async () => {
    const response = await serve(get('/'), {}, ctx().context, {
      app: appAnswering(() => page('a', 'n')),
      limits,
      pages,
    });
    expect(response.status).toBe(200);
  });
});

describe('WorkerServer — Server-Timing', () => {
  it('reports the total, a skipped edge cache and the app on an uncached answer', async () => {
    const response = await serve(get('/api/x'), {}, ctx().context, {
      app: appAnswering(() => Response.json({})),
      limits,
    });
    expect(response.headers.get('server-timing')).toMatch(FULL_SERVER_TIMING);
  });

  it('reports a miss, then a hit without the app, for a kept page', async () => {
    const cache = memoryCache();
    const { context, pending } = ctx();
    const deps = {
      app: appAnswering(() => page('a', 'n')),
      cache,
      limits,
      pages,
    };
    const miss = await serve(get('/'), {}, context, deps);
    await Promise.all(pending);
    const hit = await serve(get('/'), {}, context, deps);
    const missTiming = miss.headers.get('server-timing');
    const hitTiming = hit.headers.get('server-timing');
    expect(missTiming).toContain('edge;desc="miss"');
    expect(missTiming).toContain('app;dur=');
    expect(hitTiming).toContain('edge;desc="hit"');
    expect(hitTiming).not.toContain('app;dur=');
  });

  it('is on a refusal, which never reaches the app', async () => {
    const binding = refusing();
    const response = await serve(
      get('/app'),
      { site: binding },
      ctx().context,
      { app: appAnswering(html), limits },
    );
    const timing = response.headers.get('server-timing');
    expect(timing).toMatch(TOTAL_TIMING_PREFIX);
    expect(timing).not.toContain('app;dur=');
  });

  it('keeps timing the app already sent', async () => {
    const response = await serve(get('/api/x'), {}, ctx().context, {
      app: appAnswering(
        () => new Response('{}', { headers: { 'server-timing': 'db;dur=3' } }),
      ),
      limits,
    });
    expect(response.headers.get('server-timing')).toMatch(DB_AND_TOTAL_TIMING);
  });
});

describe('WorkerServerrTiming', () => {
  it('rounds to a tenth and never goes negative', () => {
    expect(serverTiming(12.345, { edge: 'miss', appMs: 1.26 })).toBe(
      'total;dur=12.3, edge;desc="miss", app;dur=1.3',
    );
    expect(serverTiming(-1, { edge: 'skip' })).toBe(
      'total;dur=0, edge;desc="skip"',
    );
  });
});

/** The nonce token in a Content Security Policy, which is new on every request. */
const NONCE_TOKEN = /nonce-[\w+/=-]+/gu;

/** Any UUID, such as a flow id the shell made up for a request. */
const ANY_UUID = /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/gu;

/**
 * The headers of a response, sorted by name, with what changes per request
 * (the nonce, a made-up flow id) replaced by fixed text and the timing left
 * out. Pinned so that the shell's headers are seen to stay the same.
 */
function pinned(response: Response): [string, string][] {
  return [...response.headers.entries()]
    .flatMap(([name, value]): [string, string][] =>
      name === 'server-timing'
        ? []
        : [
            [
              name,
              value
                .replaceAll(NONCE_TOKEN, 'nonce-<n>')
                .replaceAll(ANY_UUID, '<uuid>'),
            ],
          ],
    )
    .toSorted(([a], [b]) => (a < b ? -1 : Number(a > b)));
}

/** The app the header pins are answered by: JSON under /api, a page for the approval screen and the rest, a 404 for /missing. */
function pinApp(): ServeApp {
  return appAnswering((request) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      return new Response('{}', {
        headers: { 'content-type': 'application/json' },
      });
    }
    if (pathname === '/missing') {
      return new Response('not here', {
        status: 404,
        headers: { 'content-type': 'text/plain' },
      });
    }
    const nonce = request.headers.get('x-nonce') ?? '';
    return new Response(`<html><script nonce="${nonce}"></script></html>`, {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  });
}

/** Answers one pinned request with the pin app, a memory cache and the test limits. */
const answerPinned = async (request: Request, env: ServeEnv = {}) =>
  serve(request, env, ctx().context, {
    app: pinApp(),
    limits,
    cache: memoryCache(),
  });

describe('WorkerServer — pinned response headers', () => {
  it('pins the home page with no session cookie', async () => {
    expect(pinned(await answerPinned(get('/')))).toMatchSnapshot();
  });

  it('pins the home page with a domain query and no session cookie', async () => {
    expect(
      pinned(await answerPinned(get('/?domain=example.test'))),
    ).toMatchSnapshot();
  });

  it('pins the home page with a domain query and a session cookie', async () => {
    expect(
      pinned(
        await answerPinned(
          get('/?domain=example.test', { cookie: 'app_session=abc' }),
        ),
      ),
    ).toMatchSnapshot();
  });

  it('pins a public page', async () => {
    expect(pinned(await answerPinned(get('/docs')))).toMatchSnapshot();
  });

  it('pins a private page', async () => {
    expect(pinned(await answerPinned(get('/dashboard')))).toMatchSnapshot();
  });

  it('pins an API response', async () => {
    expect(pinned(await answerPinned(get('/api/checks')))).toMatchSnapshot();
  });

  it('pins the approval screen, with its opener rule and redirect-form policy', async () => {
    expect(
      pinned(await answerPinned(get('/oauth/authorize'))),
    ).toMatchSnapshot();
  });

  it('pins a static icon served by the shell', async () => {
    expect(
      pinned(
        await answerPinned(get('/icons/a.png'), {
          ASSETS: {
            fetch: async () =>
              new Response('png', { headers: { 'content-type': 'image/png' } }),
          },
        }),
      ),
    ).toMatchSnapshot();
  });

  it('pins the service worker served by the shell', async () => {
    expect(
      pinned(
        await answerPinned(get('/sw.js'), {
          ASSETS: {
            fetch: async () =>
              new Response('self', {
                headers: { 'content-type': 'application/javascript' },
              }),
          },
        }),
      ),
    ).toMatchSnapshot();
  });

  it('pins a standard file, robots.txt', async () => {
    expect(pinned(await answerPinned(get('/robots.txt')))).toMatchSnapshot();
  });

  it('pins the health answer', async () => {
    expect(pinned(await answerPinned(get('/health')))).toMatchSnapshot();
  });

  it('pins the CSP report endpoint', async () => {
    const report = new Request('https://app.test/csp/reports', {
      method: 'POST',
      headers: { 'content-type': 'application/reports+json' },
      body: '[]',
    });
    expect(pinned(await answerPinned(report))).toMatchSnapshot();
  });

  it('pins a 404 from the app', async () => {
    expect(pinned(await answerPinned(get('/missing')))).toMatchSnapshot();
  });

  it('pins a limiter refusal', async () => {
    expect(
      pinned(
        await serve(get('/app'), { site: refusing() }, ctx().context, {
          app: pinApp(),
          limits,
        }),
      ),
    ).toMatchSnapshot();
  });
});
