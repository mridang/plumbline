import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from '@jest/globals';
import ts from 'typescript';

import { packageDirectorySync } from 'package-directory';

import { EdgeLimiter } from '@/lib/cloudflare';
import { EDGE_LIMITS as APP_LIMITS } from '@/domain/shell/http/extras';

/** The binding that counts every person-counted request by address, as the app declares it. */
const OVERALL_BINDING = 'RL_ADDRESS';
/** The classes every app counts, as the app declares them. */
const GENERIC_CLASSES = APP_LIMITS.generic?.classes ?? {};

const limitClassOf = (
  pathname: string,
  method = 'GET',
  headers: Record<string, string> = {},
) =>
  EDGE_LIMITS.classify(
    new Request(`https://app.test${pathname}`, { method, headers }),
  );

/** The app's limits with the generic classes added, as the limiter counts against them. */
const EDGE_LIMITS = new EdgeLimiter({ limits: APP_LIMITS }).limits;

describe('EDGE_LIMITS', () => {
  it('counts the classes every app has, sign-in, OAuth, MCP, scans and their fetches', () => {
    expect(EDGE_LIMITS.classes).toEqual({
      ...GENERIC_CLASSES,
      auth: {
        binding: 'RL_AUTH',
        counted: 'address',
        periodSeconds: 60,
        style: 'text',
      },
      token: {
        binding: 'RL_TOKEN',
        counted: 'address',
        periodSeconds: 60,
        style: 'oauth',
      },
      register: {
        binding: 'RL_REGISTER',
        counted: 'address',
        periodSeconds: 60,
        style: 'oauth',
      },
      mcp: {
        binding: 'RL_MCP',
        counted: 'token',
        periodSeconds: 60,
        style: 'jsonrpc',
      },
      mcpAnonymous: {
        binding: 'RL_MCP_ANONYMOUS',
        counted: 'address',
        periodSeconds: 60,
        style: 'jsonrpc',
      },
      scan: {
        binding: 'RL_SCAN',
        counted: 'address',
        periodSeconds: 60,
        style: 'problem',
      },
    });
  });

  it('counts a signed-in person by their session cookie', () => {
    expect(EDGE_LIMITS.sessionCookie).toBe('better-auth.session_token');
  });

  it('counts an MCP call that carries a token as a client', () => {
    expect(limitClassOf('/mcp', 'POST', { authorization: 'Bearer t' })).toBe(
      'mcp',
    );
  });

  it('counts an MCP call with no token in the tighter anonymous class', () => {
    expect(limitClassOf('/mcp', 'POST')).toBe('mcpAnonymous');
  });

  it('puts the token endpoint in its own class', () => {
    expect(limitClassOf('/api/auth/oauth2/token', 'POST')).toBe('token');
  });

  it('puts client registration in its own class', () => {
    expect(limitClassOf('/api/auth/oauth2/register', 'POST')).toBe('register');
  });

  it.each([
    ['/api/auth/oauth2/authorize', 'GET'],
    ['/oauth/decision', 'POST'],
    ['/auth/login', 'GET'],
    ['/auth/callback', 'GET'],
    ['/api/sessions/self', 'DELETE'],
  ])('puts %s (%s) in the sign-in class', (pathname, method) => {
    expect(limitClassOf(pathname, method)).toBe('auth');
  });

  it('leaves a GET of a scan run path to the API class', () => {
    expect(limitClassOf('/api/scans/abc.def/run')).toBe('api');
  });

  it('puts starting a scan in its own class', () => {
    expect(limitClassOf('/api/scans', 'POST')).toBe('scan');
  });

  it('counts a scan run with the scans', () => {
    expect(limitClassOf('/api/scans/abc.def/run', 'POST')).toBe('scan');
  });

  it('leaves other scan paths to the API class', () => {
    expect(limitClassOf('/api/scans/abc.def', 'POST')).toBe('api');
    expect(limitClassOf('/api/scans/a/b/run', 'POST')).toBe('api');
  });

  it.each([
    ['/', 'site'],
    ['/api/scans', 'api'],
    ['/csp/reports', 'reports'],
    ['/robots.txt', 'discovery'],
  ])('puts a GET of %s in %s', (pathname, expected) => {
    expect(limitClassOf(pathname)).toBe(expected);
  });

  it('does not count the static files', () => {
    expect(limitClassOf('/_next/static/chunks/a.js')).toBeUndefined();
  });
});

const PACKAGE = packageDirectorySync({ cwd: import.meta.dirname })!;

const WRANGLER = await readFile(path.join(PACKAGE, 'wrangler.jsonc'), 'utf8');

describe('wrangler.jsonc', () => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', WRANGLER)
    .config as {
    ratelimits: {
      name: string;
      namespace_id: string;
      simple: { limit: number; period: number };
    }[];
  };

  it('declares a binding for every class and for the overall bucket, and no others', () => {
    const declared = parsed.ratelimits
      .map((r) => r.name)
      .toSorted((a, b) => Number(a > b) - Number(a < b));
    const expected = [
      ...Object.values(EDGE_LIMITS.classes).map((c) => c.binding),
      OVERALL_BINDING,
    ].toSorted((a, b) => Number(a > b) - Number(a < b));
    expect(declared).toEqual(expected);
  });

  it('gives each binding its own namespace, because namespaces share counters account-wide', () => {
    const ids = parsed.ratelimits.map((r) => r.namespace_id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses the period each class tells a refused caller to wait', () => {
    for (const spec of Object.values(EDGE_LIMITS.classes)) {
      const entry = parsed.ratelimits.find((r) => r.name === spec.binding);
      expect(entry?.simple.period).toBe(spec.periodSeconds);
    }
  });
});
