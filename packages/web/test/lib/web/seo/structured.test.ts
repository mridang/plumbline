import { describe, expect, it } from '@jest/globals';

import { SiteStructuredData } from '@/lib/web/seo/structured';

const SITE = {
  name: 'Notes',
  url: 'https://notes.test',
  description: 'Keep notes.',
  applicationCategory: 'ProductivityApplication',
  requirements: 'A modern web browser',
  features: ['Write notes', 'Find notes'],
};
const structuredData = new SiteStructuredData(SITE);

describe('landingJsonLd', () => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Record<string, unknown>[], which the values it was built from or the checks around it establish
  const graph = structuredData.landing()['@graph'] as Record<string, unknown>[];
  const byType = (type: string) => graph.find((n) => n['@type'] === type)!;

  it('describes the organisation, the site and the app', () => {
    expect(graph.map((n) => n['@type'])).toEqual([
      'Organization',
      'WebSite',
      'WebApplication',
    ]);
  });

  it('gives every node a stable id that the others point at', () => {
    const ids = graph.map((n) => n['@id']);
    expect(new Set(ids).size).toBe(3);
    expect(byType('WebSite')['publisher']).toMatchObject({
      '@id': byType('Organization')['@id'],
    });
  });

  it('says the app is free and works anywhere with a browser', () => {
    const app = byType('WebApplication');
    expect(app['isAccessibleForFree']).toBe(true);
    expect(app['offers']).toMatchObject({ price: '0' });
    expect(app['operatingSystem']).toBe('Any');
  });

  it("takes what is particular to the app from the site's identity", () => {
    const app = byType('WebApplication');
    expect(app['applicationCategory']).toBe(SITE.applicationCategory);
    expect(app['browserRequirements']).toBe(SITE.requirements);
    expect(app['featureList']).toEqual(SITE.features);
    expect(SITE.features.length).toBeGreaterThan(0);
  });
});

describe('jsonLdText', () => {
  it('can never close the script tag it is placed in', () => {
    const text = structuredData.text({
      name: '</script><script>alert(1)</script>',
    });
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toMatchObject({
      name: '</script><script>alert(1)</script>',
    });
  });
});
