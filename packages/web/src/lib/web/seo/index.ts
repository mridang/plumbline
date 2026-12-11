/**
 * @packageDocumentation
 *
 * Structured data for the public landing page, as schema.org JSON-LD, so search
 * engines and assistants can say what a site is without guessing.
 * {@link SiteStructuredData} is built from a {@link SiteIdentity} (the name, the
 * address and the other facts about the site) and produces the {@link JsonLd}
 * that the page writes into a `<script type="application/ld+json">` element.
 *
 * The folder holds `structured.ts`, which has the identity, the JSON-LD shape and
 * the builder.
 *
 * @example
 * ```ts
 * import { SiteStructuredData } from '@/lib/web/seo';
 *
 * const seo = new SiteStructuredData({
 *   name: 'Example',
 *   url: 'https://example.com',
 *   description: 'An example site',
 *   applicationCategory: 'WebApplication',
 *   requirements: 'A web browser',
 *   features: ['Search'],
 * });
 * const script = seo.text(seo.landing());
 * ```
 */

export { SiteStructuredData } from './structured';
export type { JsonLd, SiteIdentity, StructuredData } from './structured';
