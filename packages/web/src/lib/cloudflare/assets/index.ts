/**
 * @packageDocumentation
 *
 * The Workers Assets binding behind the core `Assets` interface.
 *
 * ## Example
 *
 * ```ts
 * import { CloudflareAssets } from '@/lib/cloudflare/assets';
 *
 * const assets = new CloudflareAssets(env.ASSETS);
 * const response = await assets.fetch(new Request('https://app.example.com/robots.txt'));
 * ```
 */

export { CloudflareAssets } from './assets';
export type { AssetsBinding } from './assets';
