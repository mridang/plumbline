import { describe, expect, it } from '@jest/globals';

import { EdgeLimiter } from '@/lib/cloudflare';
import { GenericRequestClasses } from '@/lib/cloudflare/edge/limit/generic';
import {
  GENERIC_PATHS,
  OVERALL_BINDING,
} from '../../../../helpers/edge-limits';
import type { LimitBinding } from '@/lib/cloudflare/limiter';

/** This test's own app: its static files, its discovery files and where reports go. */
const classes = new GenericRequestClasses({
  ...GENERIC_PATHS,
  staticPrefixes: ['/_next/'],
  discoveryPaths: new Set(['/robots.txt', '/sitemap.xml']),
  reportPath: '/csp/reports',
});
const limiter = new EdgeLimiter({
  limits: { ...classes.limits('app_session'), overallBinding: OVERALL_BINDING },
});

/** A binding that allows the first `allowance` calls per key and refuses the rest. */
function binding(allowance: number): LimitBinding & {
  readonly keys: string[];
} {
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }) => {
      keys.push(key);
      return { success: keys.filter((k) => k === key).length <= allowance };
    },
  };
}

const get = (url: string, headers: Record<string, string> = {}) =>
  new Request(`https://app.test${url}`, { headers });

/** Matches the first character of a person key. */
const PERSON_KEY_PREFIX = /^p:/u;

describe('EdgeLimiter.refusal', () => {
  it('lets a request through when there is no binding', async () => {
    expect(await limiter.refusal(get('/'), {})).toBeNull();
  });

  it('lets a request through, and says so, when the counter throws', async () => {
    const failures: string[] = [];
    const quiet = new EdgeLimiter({
      limits: classes.limits('app_session'),
      onCounterFailure: (name) => failures.push(name),
    });
    const broken: LimitBinding = {
      limit: async () => {
        throw new Error('down');
      },
    };
    expect(await quiet.refusal(get('/'), { site: broken })).toBeNull();
    expect(failures).toEqual(['site']);
  });

  it('does not count static files or CORS preflights', async () => {
    const site = binding(0);
    const env = { site, api: site, [OVERALL_BINDING]: site };
    expect(await limiter.refusal(get('/_next/static/x.js'), env)).toBeNull();
    expect(
      await limiter.refusal(
        new Request('https://app.test/api/things', { method: 'OPTIONS' }),
        env,
      ),
    ).toBeNull();
    expect(site.keys).toEqual([]);
  });

  it('refuses the request after the allowance, with Retry-After', async () => {
    const env = { site: binding(2) };
    const headers = { 'cf-connecting-ip': '203.0.113.7' };
    const allowed = [
      await limiter.refusal(get('/', headers), env),
      await limiter.refusal(get('/', headers), env),
    ];
    expect(allowed).toEqual([null, null]);
    const refused = await limiter.refusal(get('/', headers), env);
    expect(refused?.status).toBe(429);
    expect(refused?.headers.get('retry-after')).toBe('60');
  });

  it('counts callers separately', async () => {
    const env = { site: binding(1) };
    const from = (ip: string) => get('/', { 'cf-connecting-ip': ip });
    expect(await limiter.refusal(from('203.0.113.1'), env)).toBeNull();
    expect(await limiter.refusal(from('203.0.113.2'), env)).toBeNull();
    const third = await limiter.refusal(from('203.0.113.1'), env);
    expect(third?.status).toBe(429);
  });

  it('counts a person in their class and again in the overall bucket for their address', async () => {
    const api = binding(100);
    const overall = binding(100);
    await limiter.refusal(
      get('/api/recipes', {
        cookie: 'app_session=abc',
        'cf-connecting-ip': '203.0.113.7',
      }),
      { api, [OVERALL_BINDING]: overall },
    );
    expect(api.keys[0]).toMatch(PERSON_KEY_PREFIX);
    expect(overall.keys).toEqual(['a:203.0.113.7']);
  });

  it('stops a caller who makes up cookies at the overall bucket', async () => {
    const env = { api: binding(100), [OVERALL_BINDING]: binding(1) };
    const forged = (index: number) =>
      get('/api/recipes', {
        cookie: `app_session=forged${index}`,
        'cf-connecting-ip': '203.0.113.7',
      });
    expect(await limiter.refusal(forged(1), env)).toBeNull();
    const second = await limiter.refusal(forged(2), env);
    expect(second?.status).toBe(429);
  });

  it('answers a refused caller in the way its class says', async () => {
    const env = { api: binding(0) };
    const refused = await limiter.refusal(get('/api/things'), env);
    expect(refused?.headers.get('content-type')).toBe(
      'application/problem+json',
    );
  });

  it('leaves a request whose class has no spec alone', async () => {
    const odd = new EdgeLimiter({
      limits: {
        classes: {},
        classify: () => 'unknown',
        // eslint-disable-next-line sonarjs/no-undefined-assignment -- the app has no sign-in
        sessionCookie: undefined,
      },
    });
    expect(await odd.refusal(get('/'), { site: binding(0) })).toBeNull();
  });
});

describe('EdgeLimiter.limits', () => {
  it('gives back the limits it counts against', () => {
    expect(limiter.limits.sessionCookie).toBe('app_session');
  });
});
