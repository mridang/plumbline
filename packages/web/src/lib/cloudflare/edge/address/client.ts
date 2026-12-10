/**
 * @packageDocumentation
 *
 * Who a request comes from, as a rate-limit subject. An IPv6 address is reduced to its /64 prefix, because one home or office network is handed a whole /64 and a caller could otherwise rotate through 2^64 addresses to get a fresh counter on every request.
 */

import type { AddressResolver } from './resolver';

/**
 * @packageDocumentation
 *
 * Who a request comes from, as a rate-limit subject. Behind Cloudflare the
 * caller's address is in `CF-Connecting-IP`. An IPv6 address is reduced to its
 * /64 prefix, because one home or office network is handed a whole /64 and a
 * caller could otherwise rotate through 2^64 addresses to get a fresh counter
 * on every request.
 */

/** One group of an IPv6 address: one to four hex digits. */
const IPV6_GROUP = /^[0-9a-f]{1,4}$/u;

/**
 * The subject used when no header names a caller (local development).
 *
 * @public
 */
export const UNKNOWN_ADDRESS = 'unknown';

/**
 * Reduces addresses to the network a rate limit should count.
 *
 * @public
 */
export class ClientAddress implements AddressResolver {
  /**
   * The part of an address that identifies one network for rate-limiting: an
   * IPv4 address as it is, an IPv6 address as its /64 prefix
   * (`2001:db8:1:2::/64`), anything else unchanged.
   *
   * @param address - an IP address
   * @returns the address for IPv4 or other text, or the `/64` prefix for IPv6
   */
  public subjectOf(address: string): string {
    const groups = this.ipv6Groups(address);
    return groups
      ? `${groups
          .slice(0, 4)
          .map((g) => g.toString(16))
          .join(':')}::/64`
      : address;
  }

  /**
   * The rate-limit subject of a request's caller: Cloudflare's connecting
   * address, else the first hop of `X-Forwarded-For`, else
   * {@link UNKNOWN_ADDRESS}, with IPv6 reduced to its /64.
   *
   * @param headers - the request's headers
   * @returns the caller's rate-limit subject
   */
  public callerSubject(headers: Headers): string {
    const cloudflare = headers.get('cf-connecting-ip')?.trim();
    const forwarded = headers.get('x-forwarded-for')?.split(',', 1)[0]?.trim();
    const address = cloudflare || forwarded;
    return address ? this.subjectOf(address) : UNKNOWN_ADDRESS;
  }

  /**
   * Expand an IPv6 address into its eight 16-bit groups, or undefined if it is
   * not one. Handles `::` compression and an embedded IPv4 tail; a zone id
   * (`%eth0`) is ignored.
   *
   * @param address - text that may be an IPv6 address
   * @returns the eight groups, or `undefined` when the text is not IPv6
   */
  private ipv6Groups(address: string): readonly number[] | undefined {
    const bare = address.split('%', 1)[0]?.toLowerCase() ?? '';
    if (!bare.includes(':')) {
      return undefined;
    }
    const [head = '', tail, ...extra] = bare.split('::');
    if (extra.length > 0) {
      return undefined;
    }
    const before = this.words(head);
    const after = tail === undefined ? [] : this.words(tail);
    if (!before || !after) {
      return undefined;
    }
    const missing = 8 - before.length - after.length;
    if (
      (tail === undefined && missing !== 0) ||
      missing < (tail === undefined ? 0 : 1)
    ) {
      return undefined;
    }
    const groups = [
      ...before,
      ...Array.from({ length: missing }, () => '0'),
      ...after,
    ].map((group) =>
      IPV6_GROUP.test(group) ? Number.parseInt(group, 16) : Number.NaN,
    );
    return groups.length === 8 && groups.every((g) => !Number.isNaN(g))
      ? groups
      : undefined;
  }

  /**
   * The 16-bit words of one side of an address, with an IPv4 tail turned into two of them.
   *
   * @param part - one side of an address
   * @returns the 16-bit words, or `undefined` for a bad IPv4 tail
   */
  private words(part: string): readonly string[] | undefined {
    const pieces = part === '' ? [] : part.split(':');
    const last = pieces.at(-1) ?? '';
    if (!last.includes('.')) {
      return pieces;
    }
    const octets = last.split('.').map(Number);
    if (
      octets.length !== 4 ||
      octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)
    ) {
      return undefined;
    }
    const [a = 0, b = 0, c = 0, d = 0] = octets;
    return [
      ...pieces.slice(0, -1),
      (a * 256 + b).toString(16),
      (c * 256 + d).toString(16),
    ];
  }
}
