/**
 * @packageDocumentation
 *
 * The vocabulary of reading an address: what reading one comes to, and the
 * lists of names and parameters that decide what is refused or dropped.
 */

/** A dotted-quad IPv4 literal, which is refused because only names are scanned. */
export const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/u;

/** A leading `scheme://`. */
export const SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:\/\//iu;

/** What reading the input came to: the URL to scan, or why it cannot be. */
export type Target =
  | { readonly ok: true; readonly url: URL }
  | { readonly ok: false; readonly reason: string };

/** What reading the body of a request to start a scan came to. */
export type ScanRequest =
  | { readonly ok: true; readonly value: URL }
  | {
      readonly ok: false;
      readonly message: string;
      readonly errors: readonly string[];
    };

/** The longest input accepted; no real address is anywhere near it. */
export const MAX_LENGTH = 2048;

/** Hostnames that only mean something on the machine or network asking. */
export const LOCAL_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
];

/**
 * Query parameters that only say where a visitor came from (campaign tags and
 * click ids). They never change what a page serves, so they are dropped.
 */
export const TRACKING_PARAMS: ReadonlySet<string> = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'twclid',
  'li_fat_id',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  'igshid',
  'ref_src',
]);
