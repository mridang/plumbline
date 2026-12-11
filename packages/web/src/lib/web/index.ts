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
export { SiteStructuredData } from './seo/structured';
export type { SiteDocument } from './files/site';
export { SECURITY_HEADERS } from './headers/headers';
export { ContentSecurityPolicy } from './policy/csp';
export { EdgeCachePolicy } from './cache/policy';
export { Site } from './site';
export type { Answer, Exchange, Feature, Next, Timing } from './site';
export { RefuseOverLimit } from './features/refuse';
export { ServeAssets } from './features/assets';
export { ServePage } from './features/page';
export { ServeStandard } from './features/standard';
