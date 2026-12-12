/**
 * @packageDocumentation
 *
 * Decides which addresses can be the site of a repository. The test is the
 * same wherever an address comes from, so a page on GitHub itself, a package
 * registry, an address with a login in it or one that is not https is never
 * taken for the site.
 */

import type { SiteAddress } from './model';
import type { HostParser, RegistryHosts } from './ports';

/** A leading `scheme://`, capturing the scheme. */
const SCHEME_PREFIX = /^([a-z][a-z0-9+.-]*):\/\//iu;

/** GitHub's own addresses: an Actions job page is not the site that was deployed. */
const GITHUB_HOST = /(^|\.)github\.(com|io)$/u;

/**
 * Tells which addresses can be a site of a repository. A deployment names its
 * address (`environment_url`), `plumbline.yaml` lists sites, and the Website
 * field is a last resort; all three go through the same test, so a page on
 * GitHub itself, a package registry, an address with a login in it or one that
 * is not https is never taken for the site.
 */
export class SiteAddressParser {
  readonly #domainResources: HostParser;
  readonly #deployments: RegistryHosts;

  /**
   * Make the parser.
   *
   * @param domainResources - reads host names
   * @param deployments - knows the package registries and app stores
   */
  public constructor(domainResources: HostParser, deployments: RegistryHosts) {
    this.#domainResources = domainResources;
    this.#deployments = deployments;
  }

  /**
   * The host of `value`, an https address or a bare host name. An `http:` (or any
   * other) scheme is refused: a site is checked over https. Addresses on GitHub,
   * on a package registry or app store, and anything that is not a public domain
   * name are refused too.
   *
   * @param value - what the file or the deployment wrote
   * @returns the lower-cased host, or the reason the address cannot be a site
   */
  public parse(value?: unknown): SiteAddress {
    if (typeof value !== 'string' || value.trim() === '') {
      return { ok: false, reason: 'is not an address' };
    }
    const text = value.trim();
    const scheme = SCHEME_PREFIX.exec(text)?.[1];
    if (scheme !== undefined && scheme.toLowerCase() !== 'https') {
      return { ok: false, reason: 'is not an https address' };
    }
    const parsed = this.#domainResources.parseHost(text);
    if (!parsed.ok) {
      return { ok: false, reason: 'is not a public domain name' };
    }
    if (
      GITHUB_HOST.test(parsed.value) ||
      this.#deployments.isRegistryHost(parsed.value)
    ) {
      return { ok: false, reason: 'is not a site (GitHub or a registry)' };
    }
    return { ok: true, host: parsed.value.toLowerCase() };
  }
}
