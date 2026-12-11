import { describe, expect, it } from '@jest/globals';

import {
  CspReportParser,
  MAX_REPORTS_PER_REQUEST,
} from '@/lib/web/reports/parser';

const parser = new CspReportParser();

/** Matches a line break. */
const LINE_BREAK = /[\r\n]/u;

/** A Reporting API report. */
const modern = (body: Record<string, unknown>, type = 'csp-violation') => ({
  type,
  url: 'https://app.test/app',
  body,
});

describe('CspReportParser.parse', () => {
  it('reads a Reporting API report, keeping the page path and dropping its query', () => {
    expect(
      parser.parse([
        modern({
          documentURL: 'https://app.test/recipe/abc?q=secret#frag',
          blockedURL: 'https://evil.test/x.js?token=1',
          effectiveDirective: 'script-src-elem',
          disposition: 'enforce',
          sample: 'alert(1)',
          sourceFile: 'https://app.test/_next/static/a.js?v=2',
          lineNumber: 12,
        }),
      ]),
    ).toEqual([
      {
        type: 'csp-violation',
        page: '/recipe/abc',
        blocked: 'https://evil.test',
        directive: 'script-src-elem',
        disposition: 'enforce',
        sample: 'alert(1)',
        source: '/_next/static/a.js:12',
      },
    ]);
  });

  it('reads the older single-report format', () => {
    const [report] = parser.parse({
      'csp-report': {
        'document-uri': 'https://app.test/',
        'blocked-uri': 'inline',
        'violated-directive': 'script-src',
        'effective-directive': 'script-src-elem',
        disposition: 'report',
        'script-sample': 'var a',
        'source-file': 'https://app.test/',
        'line-number': 3,
      },
    });
    expect(report).toMatchObject({
      type: 'csp-violation',
      page: '/',
      blocked: 'inline',
      directive: 'script-src-elem',
      disposition: 'report',
      sample: 'var a',
    });
  });

  it('keeps the keyword for an inline, eval or Trusted Types block', () => {
    const blocked = ['inline', 'eval', 'trusted-types-sink'].map(
      (blockedURL) => parser.parse([modern({ blockedURL })])[0]?.blocked,
    );
    expect(blocked).toEqual(['inline', 'eval', 'trusted-types-sink']);
  });

  it('keeps the type of a report that is not about the CSP', () => {
    expect(
      parser.parse([modern({ message: 'x' }, 'deprecation')])[0]?.type,
    ).toBe('deprecation');
  });

  it.each([
    'chrome-extension://abc/inject.js',
    'moz-extension://abc/inject.js',
    'safari-extension://abc/inject.js',
    'safari-web-extension://abc/inject.js',
  ])('leaves out a report caused by %s', (address) => {
    expect(parser.parse([modern({ blockedURL: address })])).toEqual([]);
    expect(parser.parse([modern({ sourceFile: address })])).toEqual([]);
  });

  it('keeps the other reports in a batch that has an extension one in it', () => {
    expect(
      parser.parse([
        modern({ blockedURL: 'chrome-extension://abc/x.js' }),
        modern({ blockedURL: 'https://evil.test/x.js' }),
      ]),
    ).toHaveLength(1);
  });

  it('takes at most a fixed number from one request', () => {
    const many = Array.from({ length: 500 }, () =>
      modern({ blockedURL: 'inline' }),
    );
    expect(parser.parse(many)).toHaveLength(MAX_REPORTS_PER_REQUEST);
  });

  it('cuts every field short and strips control characters, so nothing can forge a log line', () => {
    const [report] = parser.parse([
      modern({
        sample: `${'x'.repeat(500)}\n[csp-report] {"forged":true}`,
        effectiveDirective: `a${'b'.repeat(200)}`,
        blockedURL: 'not a url\r\nforged',
      }),
    ]);
    expect(report?.sample).toHaveLength(80);
    expect(report?.directive).toHaveLength(60);
    expect(report?.blocked).not.toMatch(LINE_BREAK);
    expect(JSON.stringify(report)).not.toContain(String.raw`\n`);
  });

  it.each([
    null,
    undefined,
    'text',
    7,
    {},
    [],
    [null],
    [{}],
    [{ body: 'x' }],
    { 'csp-report': 'x' },
  ])('ignores %p, which is not a report', (body) => {
    expect(parser.parse(body)).toEqual([]);
  });

  it('ignores a field of the wrong type instead of failing', () => {
    expect(
      parser.parse([
        modern({ blockedURL: 5, documentURL: { a: 1 }, lineNumber: 'x' }),
      ]),
    ).toHaveLength(1);
  });
});
