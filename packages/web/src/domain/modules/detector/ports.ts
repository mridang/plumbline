/**
 * @packageDocumentation
 *
 * What the detector module needs from outside it. The composition root
 * satisfies each port with an object built from another module's service, so
 * this module imports no other module.
 */

/** Tells whether an address can be the address of a site. */
export interface SiteAddressCheck {
  /**
   * Whether `value` is the address of a site that can be checked.
   *
   * @param value - the address
   * @returns an answer with `ok` set when it is
   */
  parse(value: string): { readonly ok: boolean };
}

/** Reads the host out of an address or a route pattern. */
export interface HostReader {
  /**
   * The public host a text names, or why it names none.
   *
   * @param raw - the text
   * @returns the host
   */
  parseHost(
    raw: string,
  ): { readonly ok: true; readonly value: string } | { readonly ok: false };
}
