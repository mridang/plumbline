/**
 * @packageDocumentation
 *
 * Which addresses can be a site of a repository. A deployment names its address
 * (`environment_url`), `plumbline.yaml` lists sites, and the Website field is a
 * last resort; all three go through the same test, so a page on GitHub itself,
 * a package registry, an address with a login in it or one that is not https
 * is never taken for the site. The module owns no tables and imports no other
 * module: reading host names and knowing the package registries come in
 * through ports. Other code imports it only through this barrel and gets the
 * instance from `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const site = services().addresses.parse('https://app.example.com');
 * if (site.ok) {
 *   console.log(site.host);
 * }
 * ```
 */

export { SiteAddressParser } from './service';
export type { SiteAddress } from './model';
export type { HostParser, HostReading, RegistryHosts } from './ports';
