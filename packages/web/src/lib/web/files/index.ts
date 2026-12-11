/**
 * @packageDocumentation
 *
 * The standard files every site serves from its root, answered in one place so
 * no app has a route for each: `robots.txt`, `sitemap.xml`, the web app
 * manifest and `/.well-known/security.txt`, and any plain document the app
 * configures (`llms.txt`, a security policy).
 *
 * {@link SiteFiles} answers them all from one {@link SiteFilesOptions}, which
 * says what the site is. The folder holds one file per standard file
 * (`robots.ts`, `sitemap.ts`, `manifest.ts`, `security.ts`), the options in
 * `options.ts`, and `site.ts`, which ties them together.
 *
 * @example
 * ```ts
 * import { SiteFiles } from '@/lib/web/files';
 *
 * const files = new SiteFiles({
 *   origin: 'https://example.com',
 *   robots: { allow: ['/'], disallow: ['/admin'] },
 *   sitemap: [{ path: '/', lastModified: '2026-01-01' }],
 *   manifest: {
 *     name: 'Example',
 *     shortName: 'Example',
 *     description: 'An example site',
 *     themeColor: '#000000',
 *     backgroundColor: '#ffffff',
 *     categories: ['productivity'],
 *   },
 *   security: {
 *     contact: 'mailto:security@example.com',
 *     policy: 'https://example.com/security',
 *   },
 * });
 * const response = files.answer(request);
 * ```
 */

export { FILE_PATHS, SiteFiles } from './site';
export type { SiteDocument, SiteFilesOptions } from './options';
