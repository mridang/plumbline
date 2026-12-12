/**
 * @packageDocumentation
 *
 * What the config module needs from outside it: the catalogue of checks and
 * rule sets a file can name, and the reader that tells which addresses can be
 * a site. The composition root satisfies each port with an object built from
 * another module's service, so the module imports no other module.
 */

import type { SiteAddress } from './model';

/** One check of the catalogue, as far as the configuration is concerned. */
export interface CatalogueCheck {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** The catalogue version in which the check entered its tier. */
  readonly since: number;
  readonly tier: string;
}

/** One rule set of the catalogue. */
export interface CatalogueRuleSet {
  /** The name a configuration file extends, such as `plumbline:recommended`. */
  readonly id: string;
  readonly description: string;
  /** The ids of the checks the set holds. */
  readonly members: readonly string[];
}

/** The checks and rule sets a configuration file can name. */
export interface Catalogue {
  /** Every check, in catalogue order. */
  readonly checks: readonly CatalogueCheck[];
  /** Every rule set. */
  readonly ruleSets: readonly CatalogueRuleSet[];
  /**
   * The check with this id.
   *
   * @param id - the check's id
   * @returns the check, or undefined
   */
  findCheck(id: string): CatalogueCheck | undefined;
  /**
   * Whether `id` names a check.
   *
   * @param id - what the file wrote
   * @returns whether it is a check's id
   */
  isCheckId(id: string): boolean;
  /**
   * Whether `name` names a group of checks (`tag:seo`, `section:tls`).
   *
   * @param name - what the file wrote
   * @returns whether it is a group
   */
  isGroup(name: string): boolean;
  /**
   * The checks of a group.
   *
   * @param group - the group's name
   * @returns its checks
   */
  checksInGroup(group: string): readonly { readonly id: string }[];
}

/** Tells which addresses can be a site. */
export interface AddressReader {
  /**
   * The host of `value`, or why it cannot be a site.
   *
   * @param value - an https address or a bare host name
   * @returns the host, or the reason it is refused
   */
  parse(value?: unknown): SiteAddress;
}
