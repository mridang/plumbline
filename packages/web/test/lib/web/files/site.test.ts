import { describe, expect, it } from '@jest/globals';

import { FILE_PATHS, SiteFiles } from '@/lib/web/files/site';

const FILES = new SiteFiles({
  origin: 'https://notes.test',
  robots: { allow: ['/$', '/docs'], disallow: ['/api/'] },
  sitemap: [{ path: '/' }, { path: '/terms', lastModified: '2026-11-01' }],
  manifest: {
    name: 'Notes',
    shortName: 'Notes',
    description: 'Keep notes.',
    themeColor: '#ffffff',
    backgroundColor: '#ffffff',
    categories: ['productivity'],
  },
  security: {
    contact: 'mailto:security@notes.test',
    policy: 'https://notes.test/security-policy.txt',
  },
  documents: [
    {
      path: '/llms.txt',
      contentType: 'text/plain; charset=utf-8',
      body: '# Notes\n',
      crossOriginResourcePolicy: 'cross-origin',
    },
    {
      path: '/terms.txt',
      contentType: 'text/plain; charset=utf-8',
      body: 'Be kind.\n',
      cacheControl: 'public, max-age=86400',
    },
  ],
});

/** A request for `path`. */
const get = (path: string, method = 'GET'): Request =>
  new Request(`https://notes.test${path}`, { method });

describe('SiteFiles.answer', () => {
  it.each([
    [
      FILE_PATHS.robots,
      'text/plain; charset=utf-8',
      'Sitemap: https://notes.test/sitemap.xml',
    ],
    [
      FILE_PATHS.sitemap,
      'application/xml; charset=utf-8',
      '<loc>https://notes.test/terms</loc>',
    ],
    [
      FILE_PATHS.manifest,
      'application/manifest+json; charset=utf-8',
      '"short_name":"Notes"',
    ],
    [
      FILE_PATHS.security,
      'text/plain; charset=utf-8',
      'Contact: mailto:security@notes.test',
    ],
  ])('serves %s as %s', async (path, type, text) => {
    const response = FILES.answer(get(path));
    expect(response?.status).toBe(200);
    expect(response?.headers.get('content-type')).toBe(type);
    expect(await response?.text()).toContain(text);
  });

  it('serves a configured document with the headers it was given', async () => {
    const response = FILES.answer(get('/llms.txt'));
    expect(await response?.text()).toBe('# Notes\n');
    expect(response?.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8',
    );
    expect(response?.headers.get('cross-origin-resource-policy')).toBe(
      'cross-origin',
    );
    expect(response?.headers.has('cache-control')).toBe(false);
  });

  it('caches a document only when it says how, and leaves the resource policy to the shell otherwise', () => {
    const response = FILES.answer(get('/terms.txt'));
    expect(response?.headers.get('cache-control')).toBe(
      'public, max-age=86400',
    );
    expect(response?.headers.has('cross-origin-resource-policy')).toBe(false);
  });

  it('leaves every other path to the app', () => {
    expect(FILES.answer(get('/docs'))).toBeUndefined();
  });

  it('answers a HEAD request with no body', async () => {
    const response = FILES.answer(get(FILE_PATHS.robots, 'HEAD'));
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe('');
  });

  it('leaves a POST to the app', () => {
    expect(FILES.answer(get(FILE_PATHS.robots, 'POST'))).toBeUndefined();
  });

  it('keeps security.txt from going stale: re-read daily, expiry ahead of the request', async () => {
    const response = FILES.answer(
      get(FILE_PATHS.security),
      new Date('2026-10-18T00:00:00Z'),
    );
    expect(response?.headers.get('cache-control')).toBe(
      'public, max-age=86400',
    );
    expect(await response?.text()).toContain(
      'Expires: 2027-04-16T00:00:00.000Z',
    );
  });
});
