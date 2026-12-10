/**
 * @packageDocumentation
 *
 * Parsing URLs that arrive from outside (query strings, client metadata,
 * redirect addresses), where a malformed one is a normal answer, not a crash.
 */

/**
 * The URL in `text` (resolved against `base` when given), or undefined when it isn't one.
 *
 * @param text - the text that may be an address
 * @param base - what a relative address is resolved against
 * @returns the parsed address, or `undefined` when the text is not one
 */
export function parseUrl(text: string, base?: string): URL | undefined {
  try {
    return new URL(text, base);
  } catch {
    return undefined;
  }
}

/** A dot at the end of a host name. */
const TRAILING_DOT = /\.$/u;

/** A host name made only of digits and dots, which is an IP address in disguise. */
const ALL_DIGITS_AND_DOTS = /^[\d.]+$/u;

/** The longest address we will follow; real links are far shorter. */
const MAX_URL_LENGTH = 2048;

/** Name endings that are not on the public web (private networks, reserved names). */
const NOT_PUBLIC =
  /\.(local|localhost|localdomain|internal|intranet|private|lan|home|corp|test|invalid|example|arpa)$/u;

/**
 * Whether an address is a public web address that is safe to send a request
 * to: http or https on the usual ports, with a real hostname. Not an IP address
 * (of any kind), not `localhost`, not an internal or reserved name, no login in
 * the address. Call it where an address from outside enters the app, so a
 * request is never aimed at anything inside a network. It judges the name only:
 * the platform refuses the connection to a private address itself (a Worker
 * cannot reach one), which is what stops a public name that points inside.
 *
 * @param value - the address to judge
 * @returns `true` when the address is a public web address
 */
export function isPublicWebUrl(value: string): boolean {
  if (value.length > MAX_URL_LENGTH) {
    return false;
  }
  const url = parseUrl(value);
  if (!url) {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return false;
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    return false;
  }
  if (url.username || url.password) {
    return false;
  }
  // `localhost.` is the same host as `localhost`.
  const host = url.hostname.toLowerCase().replace(TRAILING_DOT, '');
  return !(
    !host.includes('.') ||
    host.startsWith('[') ||
    ALL_DIGITS_AND_DOTS.test(host) ||
    NOT_PUBLIC.test(host)
  );
}
