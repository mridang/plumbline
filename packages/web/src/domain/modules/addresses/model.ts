/**
 * @packageDocumentation
 *
 * What the addresses module answers: the host of an address that can be a
 * site, or why it cannot.
 */

/** The host of an address that can be a site, or why it cannot. */
export type SiteAddress =
  | { readonly ok: true; readonly host: string }
  | { readonly ok: false; readonly reason: string };
