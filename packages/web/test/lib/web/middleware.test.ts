import { describe, expect, it } from '@jest/globals';

import { ContentSecurityPolicy } from '@/lib/web/policy/csp';
import { ReportingEndpoints } from '@/lib/web/policy/reporting';
import { SecurityHeaders } from '@/lib/web/headers/headers';
import { SecurityMiddleware } from '@/lib/web/middleware';
import type { NonceSource } from '@/lib/web/nonce/source';

/** Nonces that count up, so a test can say exactly which request got which. */
class CountingNonces implements NonceSource {
  private count = 0;

  public generate(): string {
    this.count += 1;
    return `nonce${this.count}`;
  }
}

const reporting = new ReportingEndpoints('/reports');

/** A middleware over the library's own pieces, with the `/approve` path set apart. */
function middleware(): SecurityMiddleware {
  return new SecurityMiddleware({
    policy: new ContentSecurityPolicy({
      reporting,
      redirectingFormPaths: ['/approve'],
    }),
    headers: new SecurityHeaders({ reporting, openerPaths: ['/approve'] }),
    nonces: new CountingNonces(),
  });
}

const at = (pathname: string, headers: Record<string, string> = {}) =>
  new Request(`https://app.test${pathname}`, { headers });
const html = (headers: Record<string, string> = {}) =>
  new Response('<p>hi</p>', {
    headers: { 'content-type': 'text/html', ...headers },
  });

describe('SecurityMiddleware.begin', () => {
  it('makes a nonce and a policy that carries it for each request', () => {
    const security = middleware();
    const first = security.begin(at('/'));
    const second = security.begin(at('/'));
    expect(first.nonce).toBe('nonce1');
    expect(ContentSecurityPolicy.nonceOf(first.policy)).toBe('nonce1');
    expect(second.nonce).toBe('nonce2');
  });

  it('forwards the policy and nonce on the request, which is where Next.js looks', () => {
    const { forwarded, policy } = middleware().begin(at('/'));
    expect(forwarded.headers.get('content-security-policy')).toBe(policy);
    expect(forwarded.headers.get('x-nonce')).toBe('nonce1');
  });

  it('replaces a policy and nonce sent by the caller instead of adding to them', () => {
    const { forwarded } = middleware().begin(
      at('/', {
        'content-security-policy': "script-src 'nonce-ATTACKER'",
        'x-nonce': 'ATTACKER',
        accept: 'text/html',
      }),
    );
    expect(
      ContentSecurityPolicy.nonceOf(
        forwarded.headers.get('content-security-policy') ?? '',
      ),
    ).toBe('nonce1');
    expect(forwarded.headers.get('x-nonce')).toBe('nonce1');
    expect(forwarded.headers.get('accept')).toBe('text/html');
  });

  it('chooses the policy by the path of the request', () => {
    expect(middleware().begin(at('/approve')).policy).not.toContain(
      'form-action',
    );
    expect(middleware().begin(at('/other')).policy).toContain(
      "form-action 'self'",
    );
  });

  it('leaves the caller’s own request alone', () => {
    const request = at('/', { accept: 'text/html' });
    middleware().begin(request);
    expect(request.headers.has('content-security-policy')).toBe(false);
  });
});

describe('SecurityMiddleware.finish', () => {
  it('gives an HTML page with no policy of its own this request’s, and the security headers', () => {
    const security = middleware();
    const request = at('/');
    const context = security.begin(request);
    const out = security.finish(request, context, html());
    expect(out.headers.get('content-security-policy')).toBe(context.policy);
    expect(out.headers.get('x-frame-options')).toBe('DENY');
  });

  it('keeps the policy a page set itself', () => {
    const security = middleware();
    const request = at('/');
    const out = security.finish(
      request,
      security.begin(request),
      html({ 'Content-Security-Policy': "default-src 'none'" }),
    );
    expect(out.headers.get('content-security-policy')).toBe(
      "default-src 'none'",
    );
  });

  it('adds only the framing policy to an answer that is not a page', () => {
    const security = middleware();
    const request = at('/api');
    const out = security.finish(
      request,
      security.begin(request),
      new Response('{}', { headers: { 'content-type': 'application/json' } }),
    );
    const policy = out.headers.get('content-security-policy');
    expect(policy).toContain('frame-ancestors');
    expect(policy).not.toContain('nonce');
  });
});

describe('SecurityMiddleware.withPolicy', () => {
  it('is the form of a page worth storing: it carries the nonce to replace later', () => {
    const security = middleware();
    const context = security.begin(at('/'));
    const stored = security.withPolicy(context, html());
    expect(
      ContentSecurityPolicy.nonceOf(
        stored.headers.get('content-security-policy') ?? '',
      ),
    ).toBe('nonce1');
    expect(stored.headers.has('x-frame-options')).toBe(false);
  });
});

describe('SecurityMiddleware.revive', () => {
  it('gives a stored page this request’s nonce in its scripts and its policy', async () => {
    const security = middleware();
    const first = at('/');
    const stored = security.withPolicy(
      security.begin(first),
      new Response('<script nonce="nonce1"></script>', {
        headers: { 'content-type': 'text/html' },
      }),
    );
    const second = at('/');
    const context = security.begin(second);
    const out = await security.revive(second, context, stored);
    expect(await out.text()).toBe('<script nonce="nonce2"></script>');
    expect(
      ContentSecurityPolicy.nonceOf(
        out.headers.get('content-security-policy') ?? '',
      ),
    ).toBe('nonce2');
    expect(out.headers.get('x-frame-options')).toBe('DENY');
  });
});

describe('SecurityMiddleware.decorate', () => {
  it('adds the security headers to an answer the app never saw', () => {
    const out = middleware().decorate(
      at('/'),
      new Response('no', { status: 429 }),
    );
    expect(out.status).toBe(429);
    expect(out.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('SecurityMiddleware.handle', () => {
  it('hands the app the forwarded request and protects what it answers', async () => {
    let seen: string | null = null;
    const out = await middleware().handle(at('/'), (forwarded) => {
      seen = forwarded.headers.get('x-nonce');
      return html();
    });
    expect(seen).toBe('nonce1');
    expect(
      ContentSecurityPolicy.nonceOf(
        out.headers.get('content-security-policy') ?? '',
      ),
    ).toBe('nonce1');
    expect(out.headers.get('strict-transport-security')).toContain('max-age');
  });
});
