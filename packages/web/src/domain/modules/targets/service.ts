/**
 * @packageDocumentation
 *
 * Turning what someone typed into the box into the address to scan. People
 * type a bare domain (`example.com`), a domain with a path, or a full URL; all
 * of them become an absolute `https:` (or explicit `http:`) URL. Anything that
 * is not a public web address is refused before a single request is made: the
 * Worker also only fetches public addresses (`global_fetch_strictly_public`),
 * but a clear sentence beats a failed scan.
 *
 * The URL is also put in one canonical form, so the same page typed two ways
 * is one page: that is what is scanned, and what the cooldown between scans
 * of a page is keyed by.
 */

import {
  IPV4_LITERAL,
  LOCAL_SUFFIXES,
  MAX_LENGTH,
  SCHEME_PREFIX,
  TRACKING_PARAMS,
} from './model';
import type { ScanRequest, Target } from './model';

/**
 * The name of a raw `name=value` query pair, decoded.
 *
 * @param pair - the pair as written
 * @returns the name, or the raw name when it cannot be decoded
 */
function nameOf(pair: string): string {
  const raw = pair.split('=', 1)[0] ?? '';
  try {
    return decodeURIComponent(raw.replaceAll('+', ' '));
  } catch {
    return raw;
  }
}

/**
 * Whether a query parameter is a tracking one: a `utm_` tag or a known click id.
 *
 * @param name - the parameter's name
 * @returns whether it only says where a visitor came from
 */
function isTrackingParameter(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower);
}

/**
 * A host name without any dots at its end.
 *
 * @param name - the host name
 * @returns the name without trailing dots
 */
function stripTrailingDots(name: string): string {
  return name.endsWith('.') ? stripTrailingDots(name.slice(0, -1)) : name;
}

/**
 * Reads the address to scan out of what someone typed, and puts every
 * address in its canonical form.
 */
export class TargetsService {
  /**
   * The canonical form of a URL to scan. The URL parser already lowercases the
   * scheme and host, drops a default port and resolves `.` and `..` in the
   * path; on top of that the fragment goes (it never reaches the server), a
   * trailing dot on the host goes (`example.com.` is `example.com`), repeated
   * slashes in the path collapse to one, tracking parameters go, and the rest
   * of the query is sorted by name so its order does not matter. The query
   * pairs are kept as they were written, not decoded and encoded again, so a
   * server that reads `+` and `%20` differently gets what was typed.
   *
   * @param input - the URL
   * @returns a new URL in canonical form
   */
  public canonicalUrl(input: URL): URL {
    const kept = input.search
      .slice(1)
      .split('&')
      .filter((pair) => pair !== '')
      .filter((pair) => !isTrackingParameter(nameOf(pair)))
      .toSorted((a, b) => {
        const [x, y] = [nameOf(a), nameOf(b)];
        if (x < y) {
          return -1;
        }
        return x > y ? 1 : 0;
      });
    const secret = input.password === '' ? '' : `:${input.password}`;
    const credentials =
      input.username === '' && input.password === ''
        ? ''
        : `${input.username}${secret}@`;
    const port = input.port === '' ? '' : `:${input.port}`;
    const host = `${stripTrailingDots(input.hostname)}${port}`;
    const path = input.pathname.replaceAll(/\/{2,}/gu, '/');
    const search = kept.length === 0 ? '' : `?${kept.join('&')}`;
    return new URL(`${input.protocol}//${credentials}${host}${path}${search}`);
  }

  /**
   * The address a scan is asked for in a request body.
   *
   * @param body - the request body
   * @returns the address in its canonical form, or what is wrong with the body
   */
  public parseRequest(body: Readonly<Record<string, unknown>>): ScanRequest {
    const { url } = body;
    if (typeof url !== 'string') {
      return {
        ok: false,
        message: 'Say which site to scan.',
        errors: ['url: must be a string'],
      };
    }
    const target = this.read(url);
    return target.ok
      ? { ok: true, value: target.url }
      : {
          ok: false,
          message: target.reason,
          errors: [`url: ${target.reason}`],
        };
  }

  /**
   * The URL to scan for an input, or the reason it is refused. A missing scheme
   * means `https:`. Only `http:` and `https:` are scanned, the host must be a
   * dotted public name (no IP literals, no `localhost`, no single-label intranet
   * names), and credentials in the URL are refused rather than sent on. The
   * URL given back is the canonical one.
   *
   * @param input - what was typed
   * @returns the URL to scan, or why it cannot be
   */
  public read(input: string): Target {
    const trimmed = input.trim();
    if (trimmed === '') {
      return { ok: false, reason: 'Enter a domain or a URL to scan.' };
    }
    if (trimmed.length > MAX_LENGTH) {
      return { ok: false, reason: 'That address is too long.' };
    }
    const withScheme = SCHEME_PREFIX.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    if (!URL.canParse(withScheme)) {
      return { ok: false, reason: 'That is not a domain or a URL.' };
    }
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return {
        ok: false,
        reason: 'Only http and https addresses can be scanned.',
      };
    }
    if (url.username !== '' || url.password !== '') {
      return { ok: false, reason: 'Leave the user name and password out.' };
    }
    const hostname = stripTrailingDots(url.hostname.toLowerCase());
    if (IPV4_LITERAL.test(hostname) || hostname.startsWith('[')) {
      return { ok: false, reason: 'Enter a domain name, not an IP address.' };
    }
    if (
      !hostname.includes('.') ||
      hostname === 'localhost' ||
      LOCAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
    ) {
      return { ok: false, reason: 'Only public domains can be scanned.' };
    }
    return { ok: true, url: this.canonicalUrl(url) };
  }
}
