/**
 * @packageDocumentation
 *
 * `sitemap.xml`: the pages worth indexing. A page has a date only when it has
 * an honest one, the day its text last changed; `changefreq` and `priority` are
 * ignored by Google and Bing, so they are not sent.
 */

/** A page of the sitemap. */
export interface SitemapPage {
  /** The page's path. */
  readonly path: string;
  /** The day its text last changed, as `YYYY-MM-DD`, when that is known. */
  readonly lastModified?: string;
}

/** An entry as the sitemap lists it. */
export interface SitemapEntry {
  /** The page's absolute address. */
  readonly url: string;
  /** When its text last changed, when that is known. */
  readonly lastModified?: Date;
}

/** The characters that cannot stand in XML text, and what stands for each. */
const XML_ESCAPES = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
]);

/** A XML special character. */
const XML_SPECIAL = /[&<>]/gu;

/**
 * The sitemap of a site.
 *
 * @public
 */
export class SitemapFile {
  /**
   * Make the file.
   *
   * @param origin - the site's public address, with no trailing slash
   * @param pages - the pages to list
   */
  public constructor(
    private readonly origin: string,
    private readonly pages: readonly SitemapPage[],
  ) {}

  /**
   * The entries of the sitemap.
   *
   * @returns one entry for each page
   */
  public entries(): readonly SitemapEntry[] {
    return this.pages.map(({ path, lastModified }) => ({
      url: `${this.origin}${path}`,
      ...(lastModified
        ? { lastModified: new Date(`${lastModified}T00:00:00Z`) }
        : {}),
    }));
  }

  /**
   * The file as crawlers read it.
   *
   * @returns the XML of `sitemap.xml`
   */
  public xml(): string {
    const urls = this.entries().map((entry) =>
      [
        '<url>',
        `<loc>${entry.url.replaceAll(XML_SPECIAL, (c) => XML_ESCAPES.get(c) ?? c)}</loc>`,
        ...(entry.lastModified
          ? [`<lastmod>${entry.lastModified.toISOString()}</lastmod>`]
          : []),
        '</url>',
      ].join(''),
    );
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  }
}
