import { describe, expect, it } from '@jest/globals';

import { ReportingEndpoints } from '@/lib/web/policy/reporting';
import { SecurityHeaders } from '@/lib/web/headers/headers';
import { SECURITY_HEADERS } from '@/lib/web/headers/defaults';

const OPEN_FILES = /^\/(icon\.svg|robots\.txt)$/u;
const PUBLIC_PAGES: ReadonlySet<string> = new Set(['/', '/about']);
const APPROVAL = '/approve';

const securityHeaders = new SecurityHeaders({
  reporting: new ReportingEndpoints('/reports'),
  openFiles: OPEN_FILES,
  publicPages: PUBLIC_PAGES,
  openerPaths: [APPROVAL],
});

const at = (pathname: string) => new Request(`https://app.test${pathname}`);
const html = (headers: Record<string, string> = {}) =>
  new Response('<p>hi</p>', {
    headers: { 'content-type': 'text/html; charset=utf-8', ...headers },
  });

describe('SecurityHeaders.openerPolicyFor', () => {
  it('lets the window that opened a popup keep its link to it', () => {
    expect(securityHeaders.openerPolicyFor(APPROVAL)).toBe('unsafe-none');
  });

  it('cuts other windows off everywhere else', () => {
    for (const pathname of ['/', '/some/page', '/token', '/mcp']) {
      expect(securityHeaders.openerPolicyFor(pathname)).toBe('same-origin');
    }
  });
});

describe('SecurityHeaders.resourcePolicyFor', () => {
  it('keeps pages and data to this site', () => {
    for (const route of ['/', '/some/page', '/some/page/abc', '/api/things']) {
      expect(securityHeaders.resourcePolicyFor(route)).toBe('same-site');
    }
  });

  it('opens the files other sites embed or fetch on purpose', () => {
    for (const route of ['/icon.svg', '/robots.txt']) {
      expect(securityHeaders.resourcePolicyFor(route)).toBe('cross-origin');
    }
  });

  it('opens nothing when no file is declared open', () => {
    const closed = new SecurityHeaders({
      reporting: new ReportingEndpoints('/reports'),
    });
    expect(closed.resourcePolicyFor('/icon.svg')).toBe('same-site');
  });
});

describe('SecurityHeaders.apply', () => {
  it('adds the security headers to every response and leaves the body alone', async () => {
    const out = securityHeaders.apply(at('/some/page'), html());
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(out.headers.get(name)).toBe(value);
    }
    expect(await out.text()).toBe('<p>hi</p>');
  });

  it('sends the popup path with an opener policy a popup client can live with', () => {
    expect(
      securityHeaders
        .apply(at(APPROVAL), html())
        .headers.get('cross-origin-opener-policy'),
    ).toBe('unsafe-none');
    expect(
      securityHeaders
        .apply(at('/some/page'), html())
        .headers.get('cross-origin-opener-policy'),
    ).toBe('same-origin');
  });

  it('keeps the security headers a route set itself', () => {
    const out = securityHeaders.apply(
      at(APPROVAL),
      html({
        'X-Frame-Options': 'SAMEORIGIN',
        'Content-Security-Policy': "frame-ancestors 'none'",
        'Cross-Origin-Resource-Policy': 'same-origin',
      }),
    );
    expect(out.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
    expect(out.headers.get('Content-Security-Policy')).toBe(
      "frame-ancestors 'none'",
    );
    expect(out.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
  });

  it('keeps the status of a redirect and where it goes', () => {
    const out = securityHeaders.apply(
      at('/'),
      Response.redirect('https://app.test/some/page', 307),
    );
    expect(out.status).toBe(307);
    expect(out.headers.get('Location')).toBe('https://app.test/some/page');
  });

  it('sends the headers it was given in place of the defaults', () => {
    const own = new SecurityHeaders({
      reporting: new ReportingEndpoints('/reports'),
      headers: { 'X-Own': '1' },
    });
    const out = own.apply(at('/'), html());
    expect(out.headers.get('X-Own')).toBe('1');
    expect(out.headers.has('X-Frame-Options')).toBe(false);
  });

  it('leaves an upgrade untouched', () => {
    const upgrade = new Response(null, { status: 200 });
    Reflect.defineProperty(upgrade, 'status', { value: 101 });
    expect(securityHeaders.apply(at('/'), upgrade)).toBe(upgrade);
  });
});

describe('Cross-Origin-Resource-Policy', () => {
  it('is sent on every response, and a route may set its own', () => {
    expect(
      securityHeaders
        .apply(at('/some/page'), html())
        .headers.get('Cross-Origin-Resource-Policy'),
    ).toBe('same-site');
    expect(
      securityHeaders
        .apply(at('/icon.svg'), html())
        .headers.get('Cross-Origin-Resource-Policy'),
    ).toBe('cross-origin');
  });
});

describe('X-Robots-Tag', () => {
  it('keeps crawlers out of every page except the public ones', () => {
    for (const route of [
      '/some/page',
      '/some/page/abc',
      '/api/things',
      APPROVAL,
    ]) {
      expect(
        securityHeaders.apply(at(route), html()).headers.get('X-Robots-Tag'),
      ).toBe('noindex, nofollow');
    }
    for (const route of PUBLIC_PAGES) {
      expect(
        securityHeaders.apply(at(route), html()).headers.get('X-Robots-Tag'),
      ).toBeNull();
    }
  });

  it('leaves the files crawlers are meant to read unmarked', () => {
    for (const route of ['/icon.svg', '/robots.txt']) {
      expect(
        securityHeaders.apply(at(route), html()).headers.get('X-Robots-Tag'),
      ).toBeNull();
    }
  });
});

describe('Reporting-Endpoints', () => {
  it('tells the browser where the policies send their reports, on every response', () => {
    for (const pathname of ['/', '/some/page', '/api/things', APPROVAL]) {
      expect(
        securityHeaders
          .apply(at(pathname), html())
          .headers.get('reporting-endpoints'),
      ).toBe('csp-endpoint="/reports"');
    }
  });
});

describe('SECURITY_HEADERS', () => {
  it('forbids framing by anyone', () => {
    expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
    expect(SECURITY_HEADERS['Content-Security-Policy']).toContain(
      "frame-ancestors 'none'",
    );
  });

  it('lasts two years, covers subdomains and asks to be preloaded', () => {
    expect(SECURITY_HEADERS['Strict-Transport-Security']).toBe(
      'max-age=63072000; includeSubDomains; preload',
    );
  });

  it('puts the origin in its own agent cluster', () => {
    expect(SECURITY_HEADERS['Origin-Agent-Cluster']).toBe('?1');
  });

  it("switches off every feature of OWASP's list, leaving only the clipboard for this origin", () => {
    const parts = SECURITY_HEADERS['Permissions-Policy'].split(', ');
    expect(parts).toHaveLength(29);
    expect(parts).toContain('clipboard-write=(self)');
    expect(parts).toContain('interest-cohort=()');
    expect(parts).toContain('sync-xhr=()');
    expect(parts.filter((part) => !part.endsWith('=()'))).toEqual([
      'clipboard-write=(self)',
    ]);
  });

  it('turns off DNS prefetching and cross-domain policy files', () => {
    expect(SECURITY_HEADERS['X-DNS-Prefetch-Control']).toBe('off');
    expect(SECURITY_HEADERS['X-Permitted-Cross-Domain-Policies']).toBe('none');
  });
});
