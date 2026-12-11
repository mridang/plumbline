/**
 * @packageDocumentation
 *
 * Which addresses can be a site of a repository. A deployment names its address
 * (`environment_url`), `plumbline.yaml` lists sites, and the Website field is a
 * last resort; all three go through the same test, so a page on GitHub itself,
 * a package registry, an address with a login in it or one that is not https is
 * never taken for the site.
 */

import type { DomainsService } from '@/domain/modules/domains';
import type { GithubService } from '@/domain/modules/github';

/** The host of an address that can be a site, or why it cannot. */
export type SiteAddress =
  | { readonly ok: true; readonly host: string }
  | { readonly ok: false; readonly reason: string };

/** A leading `scheme://`, capturing the scheme. */
const SCHEME_PREFIX = /^([a-z][a-z0-9+.-]*):\/\//iu;

/** GitHub's own addresses: an Actions job page is not the site that was deployed. */
const GITHUB_HOST = /(^|\.)github\.(com|io)$/u;

/** Tells which addresses can be a site. */
export class SiteAddressParser {
  readonly #domainResources: Pick<DomainsService, 'parseHost'>;
  readonly #deployments: Pick<GithubService, 'isRegistryHost'>;

  /**
   * Make the parser.
   *
   * @param domainResources - reads host names
   * @param deployments - knows the package registries and app stores
   */
  public constructor(
    domainResources: Pick<DomainsService, 'parseHost'>,
    deployments: Pick<GithubService, 'isRegistryHost'>,
  ) {
    this.#domainResources = domainResources;
    this.#deployments = deployments;
  }

  /**
   * The host of `value`, an https address or a bare host name. An `http:` (or any
   * other) scheme is refused: a site is checked over https. Addresses on GitHub,
   * on a package registry or app store, and anything that is not a public domain
   * name are refused too.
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
