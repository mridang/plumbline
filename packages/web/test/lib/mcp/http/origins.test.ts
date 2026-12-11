import { describe, expect, it } from '@jest/globals';

import { OriginPolicy } from '@/lib/mcp/http/origins';

const SELF = 'https://app.example';
const policy = new OriginPolicy(['claude.ai'], () => [
  'chrome-extension://abc',
]);

describe('OriginPolicy.allows', () => {
  it('lets a request with no origin through', () => {
    expect(policy.allows(null, SELF)).toBe(true);
  });

  it('lets the endpoint its own origin', () => {
    expect(policy.allows(SELF, SELF)).toBe(true);
  });

  it('lets a listed host and its subdomains over HTTPS', () => {
    expect(policy.allows('https://claude.ai', SELF)).toBe(true);
    expect(policy.allows('https://tools.claude.ai', SELF)).toBe(true);
  });

  it('refuses a listed host over plain HTTP', () => {
    expect(policy.allows('http://claude.ai', SELF)).toBe(false);
  });

  it('refuses a host that only ends with a listed name', () => {
    expect(policy.allows('https://evilclaude.ai', SELF)).toBe(false);
  });

  it('lets a loopback address through, over any scheme', () => {
    expect(policy.allows('http://localhost:3000', SELF)).toBe(true);
    expect(policy.allows('http://127.0.0.1:8080', SELF)).toBe(true);
  });

  it('lets an origin added at request time through, matched exactly', () => {
    expect(policy.allows('chrome-extension://abc', SELF)).toBe(true);
    expect(policy.allows('chrome-extension://abcd', SELF)).toBe(false);
  });

  it('refuses an origin that is not a URL', () => {
    expect(policy.allows('not a url', SELF)).toBe(false);
  });

  it('refuses an origin that carries a path', () => {
    expect(policy.allows('https://claude.ai/chat', SELF)).toBe(false);
  });
});

describe('OriginPolicy.headers', () => {
  it('echoes an allowed origin and offers the CORS methods', () => {
    const headers = policy.headers('https://claude.ai', SELF);
    expect(headers['Access-Control-Allow-Origin']).toBe('https://claude.ai');
    expect(headers['Access-Control-Allow-Methods']).toBe('POST, OPTIONS');
    expect(headers['Vary']).toBe('Origin');
  });

  it('gives no CORS headers to a refused origin', () => {
    expect(policy.headers('https://evil.example', SELF)).toEqual({});
  });

  it('gives no CORS headers to a request with no origin', () => {
    expect(policy.headers(null, SELF)).toEqual({});
  });
});
