import { describe, expect, it } from '@jest/globals';

import {
  BRAND_NAME,
  BRAND_SHORT_NAME,
  BRAND_URL,
  CRAWLABLE_PATHS,
  INDEX_BY_DEFAULT,
  MANIFEST_EXTRAS,
  PRIVATE_PATHS,
  SITEMAP_PAGES,
  THEME_COLOR,
} from '@/domain/shell/brand';
import { SECTIONS, TAGS } from '@/domain/modules/checks';

describe('the brand', () => {
  it('is named and placed as the site says', () => {
    expect(BRAND_NAME).toBe('Plumbline');
    expect(BRAND_SHORT_NAME).toBe('Plumbline');
    expect(BRAND_URL).toBe('https://plumbline.apps.mrida.ng');
  });

  it('has a short name that fits under a home-screen icon', () => {
    expect(BRAND_SHORT_NAME.length).toBeLessThanOrEqual(12);
  });

  it('colours the browser bar the paper of the page', () => {
    expect(THEME_COLOR).toBe('#f7f7f5');
  });
});

describe('what crawlers may read', () => {
  it('is the scan page, the checks, the docs and the legal pages, which may be indexed', () => {
    expect(INDEX_BY_DEFAULT).toBe(true);
    expect(CRAWLABLE_PATHS).toEqual([
      '/$',
      '/checks',
      '/docs',
      '/privacy',
      '/terms',
    ]);
    expect(SITEMAP_PAGES).toEqual([
      { path: '/' },
      { path: '/checks' },
      { path: '/checks/sets/recommended' },
      { path: '/checks/sets/advanced' },
      { path: '/checks/tags' },
      ...SECTIONS.map((section) => ({ path: `/checks/areas/${section.id}` })),
      ...TAGS.map((tag) => ({ path: `/checks/tags/${tag}` })),
      { path: '/checks/webhint' },
      { path: '/docs' },
      { path: '/privacy', lastModified: '2026-11-01' },
      { path: '/terms', lastModified: '2026-11-01' },
    ]);
  });

  it('keeps them out of the signed-in pages, the API, sign-in, OAuth and MCP', () => {
    expect(PRIVATE_PATHS).toEqual([
      '/dashboard',
      '/domains',
      '/repos',
      '/connect',
      '/login',
      '/api/',
      '/auth/',
      '/oauth/',
      '/mcp',
    ]);
  });
});

describe('what the installed app offers', () => {
  it('offers shortcuts to scan a site and to the dashboard, and nothing else', () => {
    expect(Object.keys(MANIFEST_EXTRAS)).toEqual(['shortcuts']);
    expect(MANIFEST_EXTRAS.shortcuts?.map((s) => s.url)).toEqual([
      '/?source=pwa-shortcut#scan',
      '/dashboard?source=pwa-shortcut',
    ]);
  });
});
