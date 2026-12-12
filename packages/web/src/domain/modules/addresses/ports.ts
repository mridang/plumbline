/**
 * @packageDocumentation
 *
 * What the addresses module needs from outside it: how host names are read the
 * way the app does everywhere else, and which hosts are package registries and
 * app stores. The composition root satisfies each port with an object built
 * from another module's service.
 */

/** What reading a host name gives. */
export type HostReading =
  { readonly ok: true; readonly value: string } | { readonly ok: false };

/** Reads host names the way the app does everywhere else. */
export interface HostParser {
  /**
   * The host a person wrote (a bare domain or any URL on it), or why it is not a public domain.
   *
   * @param raw - the text
   * @returns the host
   */
  parseHost(raw?: unknown): HostReading;
}

/** Knows the hosts of package registries and app stores. */
export interface RegistryHosts {
  /**
   * Whether `host` is a package registry or an app store.
   *
   * @param host - the host name
   * @returns whether it is one
   */
  isRegistryHost(host: string): boolean;
}
