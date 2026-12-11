import { describe, expect, it } from '@jest/globals';

import { GenericRequestClasses } from '@/lib/cloudflare/edge/limit/generic';
import {
  GENERIC_CLASSES,
  GENERIC_PATHS,
} from '../../../../helpers/edge-limits';
import type { GenericClass } from '@/lib/cloudflare/edge/limit/classes';

const classes = new GenericRequestClasses({
  ...GENERIC_PATHS,
  staticPrefixes: ['/_next/', '/static/'],
  discoveryPaths: new Set(['/robots.txt', '/sitemap.xml', '/api/spec']),
  reportPath: '/csp/reports',
});

const get = (url: string) => new Request(`https://app.test${url}`);

describe('GenericRequestClasses.kindOf', () => {
  it.each<[string, GenericClass | undefined]>([
    ['/_next/anything.bin', undefined],
    ['/static/x.js', undefined],
    ['/csp/reports', 'reports'],
    ['/img', 'cover'],
    ['/api/things', 'api'],
    ['/api/things/abc', 'api'],
    ['/rpc/anything', 'api'],
    ['/api/spec', 'discovery'],
    ['/.well-known/anything', 'discovery'],
    ['/robots.txt', 'discovery'],
    ['/', 'site'],
    ['/anything/at/all', 'site'],
  ])('puts %s in %s', (pathname, expected) => {
    expect(classes.kindOf(pathname)).toBe(expected);
  });
});

describe('GenericRequestClasses.limits', () => {
  const limits = classes.limits('app_session');

  it('counts the classes every app has, and tells a visitor with a session apart by its cookie', () => {
    expect(limits.classes).toBe(GENERIC_CLASSES);
    expect(limits.sessionCookie).toBe('app_session');
    expect(limits.classify(get('/'))).toBe('site');
    expect(limits.classify(get('/_next/x.js'))).toBeUndefined();
  });

  it('has no session cookie for an app with no sign-in', () => {
    expect(classes.limits().sessionCookie).toBeUndefined();
  });
});
