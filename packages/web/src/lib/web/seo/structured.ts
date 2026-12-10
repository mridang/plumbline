/**
 * @packageDocumentation
 *
 * Structured data (schema.org, as JSON-LD) for the public landing page, so
 * search engines and assistants can say what the site is without guessing.
 */

/**
 * What a site says about itself, for its structured data.
 *
 * @public
 */
export interface SiteIdentity {
  /** The name of the site. */
  readonly name: string;
  /** The public address, with no trailing slash. */
  readonly url: string;
  /** The default description. */
  readonly description: string;
  /** The schema.org application category. */
  readonly applicationCategory: string;
  /** What a visitor needs to use the app. */
  readonly requirements: string;
  /** What the app does, one short sentence each. */
  readonly features: readonly string[];
}

/** A JSON-LD document: its context and the graph of what it describes. */
export interface JsonLd {
  /** The vocabulary the graph is written in. */
  readonly '@context': string;
  /** What the page describes. */
  readonly '@graph': readonly object[];
}

/**
 * Builds the structured data of the site's pages.
 *
 * @public
 */
export interface StructuredData {
  /**
   * The landing page's structured data: the organisation, the site and the app.
   *
   * @returns the JSON-LD graph of the landing page
   */
  landing(): JsonLd;
  /**
   * JSON-LD as text that is safe to put inside a `<script>` element.
   *
   * @param data - the structured data to write
   * @returns JSON that cannot close a `<script>` element
   */
  text(data: unknown): string;
}

/**
 * Writes schema.org structured data from what a site says about itself.
 *
 * @public
 */
export class SiteStructuredData implements StructuredData {
  /**
   * Make a writer for one site.
   *
   * @param site - what the site says about itself
   */
  public constructor(private readonly site: SiteIdentity) {}

  /**
   * The landing page's structured data: the organisation, the site and the app.
   * What is particular to the app (its schema.org category, what a visitor must
   * have, and its feature list) comes from the site's identity.
   *
   * @returns the JSON-LD graph of the landing page
   */
  public landing(): JsonLd {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${this.site.url}/#organization`,
          name: this.site.name,
          url: this.site.url,
          logo: `${this.site.url}/icons/icon-512.png`,
        },
        {
          '@type': 'WebSite',
          '@id': `${this.site.url}/#website`,
          url: this.site.url,
          name: this.site.name,
          description: this.site.description,
          inLanguage: 'en',
          publisher: { '@id': `${this.site.url}/#organization` },
        },
        {
          '@type': 'WebApplication',
          '@id': `${this.site.url}/#app`,
          name: this.site.name,
          url: this.site.url,
          description: this.site.description,
          applicationCategory: this.site.applicationCategory,
          operatingSystem: 'Any',
          browserRequirements: this.site.requirements,
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          featureList: this.site.features,
          publisher: { '@id': `${this.site.url}/#organization` },
        },
      ],
    };
  }

  /**
   * JSON-LD as text that is safe to put inside a `<script>` element: a `<` in
   * the data can never close the tag or open a comment.
   *
   * @param data - the structured data to write
   * @returns JSON that cannot close a `<script>` element
   */
  public text(data: unknown): string {
    return JSON.stringify(data).replaceAll('<', String.raw`\u003c`);
  }
}
