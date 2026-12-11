/**
 * @packageDocumentation
 *
 * The shell of a web app: set up once from plain values, it gives every
 * response the security headers, a Content Security Policy with a fresh nonce,
 * the cache rules, rate limits, the standard files (`robots.txt`, `sitemap.xml`,
 * the manifest, `security.txt`) and the structured data of the site.
 */

export { WebShell } from './shell';
export { StaticAssets } from './assets';
export type { AssetRule, StaticAssetsOptions } from './assets';
export type { ShellApp, ShellParts } from './shell';
export { SiteStructuredData } from './seo';
export type { SiteDocument } from './files';
export { SECURITY_HEADERS } from './headers';
export { ContentSecurityPolicy } from './policy';
export { EdgeCachePolicy } from './cache';
export { Site } from './site';
export type { Answer, Exchange, Feature, Next, Timing } from './site';
export {
  RefuseOverLimit,
  ServeAssets,
  ServePage,
  ServeStandard,
} from './features';
