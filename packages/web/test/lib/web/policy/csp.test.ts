import { describe, expect, it } from '@jest/globals';

import { ContentSecurityPolicy } from '@/lib/web/policy/csp';
import { ReportingEndpoints } from '@/lib/web/policy/reporting';

const IMG_SOURCES = ['https://images.test'];
const EXTRA = ["script-src-attr 'none'"];
const APPROVAL = '/approve';

const policy = new ContentSecurityPolicy({
  reporting: new ReportingEndpoints('/reports'),
  imgSources: IMG_SOURCES,
  extraDirectives: EXTRA,
  redirectingFormPaths: [APPROVAL],
});

describe('ContentSecurityPolicy.build', () => {
  const csp = policy.build('abc123==');
  const directive = (name: string) =>
    csp.split('; ').find((d) => d.startsWith(`${name} `));

  it('lets only scripts that carry the nonce run, and the ones they load', () => {
    expect(directive('script-src')).toBe(
      "script-src 'self' 'nonce-abc123==' 'strict-dynamic'",
    );
  });

  it('puts the nonce on styles as well', () => {
    expect(directive('style-src')).toBe("style-src 'self' 'nonce-abc123=='");
  });

  it('never allows inline script or eval', () => {
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('denies by default, so only what is listed can load', () => {
    expect(directive('default-src')).toBe("default-src 'none'");
  });

  it.each([
    'script-src',
    'style-src',
    'img-src',
    'font-src',
    'connect-src',
    'manifest-src',
    'worker-src',
  ])('names %s itself, since nothing falls back to the default', (name) => {
    expect(directive(name)).toMatch(new RegExp(`^${name} 'self'`, 'u'));
  });

  it('allows pictures from this site, data and the places it was given, nothing else', () => {
    expect(directive('img-src')).toBe(
      ['img-src', "'self'", 'data:', ...IMG_SOURCES].join(' '),
    );
    expect(directive('connect-src')).toBe("connect-src 'self'");
    expect(directive('font-src')).toBe("font-src 'self'");
  });

  it('allows pictures from this site and data alone when given no others', () => {
    const bare = new ContentSecurityPolicy({
      reporting: new ReportingEndpoints('/reports'),
    }).build('n');
    expect(bare).toContain("img-src 'self' data:;");
  });

  it('adds the directives it was given to both kinds of policy', () => {
    for (const surface of ['standard', 'redirecting-form'] as const) {
      expect(policy.build('abc123==', surface).split('; ')).toEqual(
        expect.arrayContaining(EXTRA),
      );
    }
  });

  it('forbids plugins, frames, media and a rewritten <base>', () => {
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('frame-src')).toBe("frame-src 'none'");
    expect(directive('media-src')).toBe("media-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'self'");
  });

  it('lets nobody frame it, and forces https', () => {
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('forbids framing altogether on a page whose form redirects away', () => {
    const redirecting = policy.build('abc123==', 'redirecting-form');
    expect(redirecting).toContain("frame-ancestors 'none'");
    expect(redirecting).toContain("script-src 'self' 'nonce-abc123=='");
  });

  it('names no form-action on a page whose form redirects away, so the redirect is allowed', () => {
    // A browser checks the form's redirect (to another site's address) against
    // form-action. `'self'` there would block returning to the app the person
    // just approved.
    expect(policy.build('abc123==', 'redirecting-form')).not.toContain(
      'form-action',
    );
    expect(policy.build('abc123==', 'standard')).toContain(
      "form-action 'self'",
    );
  });

  it('points every policy at the report group and address', () => {
    for (const surface of ['standard', 'redirecting-form'] as const) {
      const built = policy.build('abc', surface);
      expect(built).toContain('report-to csp-endpoint');
      expect(built).toContain('report-uri /reports');
    }
  });
});

describe('ContentSecurityPolicy.surfaceFor', () => {
  it('gives the paths it was told about their own policy and every other path the standard one', () => {
    expect(policy.surfaceFor(APPROVAL)).toBe('redirecting-form');
    for (const pathname of ['/', '/some/page', `${APPROVAL}/x`, '/mcp']) {
      expect(policy.surfaceFor(pathname)).toBe('standard');
    }
  });
});

describe('ContentSecurityPolicy.buildFor', () => {
  it('builds the policy of the surface the path belongs to', () => {
    expect(policy.buildFor('n', APPROVAL)).toBe(
      policy.build('n', 'redirecting-form'),
    );
    expect(policy.buildFor('n', '/')).toBe(policy.build('n', 'standard'));
  });
});

describe('ContentSecurityPolicy.nonceOf', () => {
  it('reads the nonce back out of a policy, which is how Next.js finds it', () => {
    expect(ContentSecurityPolicy.nonceOf(policy.build('xyz=='))).toBe('xyz==');
    expect(ContentSecurityPolicy.nonceOf("default-src 'self'")).toBeUndefined();
  });
});
