import { describe, expect, it } from '@jest/globals';

import { BRAND_URL, SITEMAP_PAGES } from '@/domain/shell/brand';
import { APP_FILES } from '@/domain/shell/http/protections';

describe('sitemap', () => {
  const entries = APP_FILES.sitemap.entries();

  it('lists the pages the app names, by full address', () => {
    expect(entries.map((entry) => entry.url)).toEqual(
      SITEMAP_PAGES.map((page) => `${BRAND_URL}${page.path}`),
    );
  });

  it('dates a page by the day its text last changed, and gives the others no made-up date', () => {
    expect(entries.map((entry) => entry.lastModified)).toEqual(
      SITEMAP_PAGES.map((page) =>
        page.lastModified
          ? new Date(`${page.lastModified}T00:00:00Z`)
          : undefined,
      ),
    );
  });

  it('does not send the hints search engines ignore', () => {
    const xml = APP_FILES.sitemap.xml();
    expect(xml).not.toContain('<changefreq>');
    expect(xml).not.toContain('<priority>');
  });
});
