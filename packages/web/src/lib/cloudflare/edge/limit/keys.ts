/**
 * @packageDocumentation
 *
 * The key a class counts a request under, so that one person, one token or one
 * network is one counter and nothing in the key reveals who it is.
 */

import { ClientAddress } from '../address/client';
import type { AddressResolver } from '../address/resolver';
import type { Counted } from './classes';

/** An `Authorization: Bearer <token>` header, capturing the token. */
const BEARER_HEADER = /^Bearer\s+(\S+)$/iu;

/**
 * Makes the counter key of a request.
 *
 * @public
 */
export class CounterKeys {
  /**
   * Make the key maker.
   *
   * @param addresses - how a caller's network is worked out
   */
  public constructor(
    private readonly addresses: AddressResolver = new ClientAddress(),
  ) {}

  /**
   * The key a class counts a request under. A person is a hash of the session
   * cookie (falling back to the address when there is none, so a caller with
   * no cookie shares the address's budget), a token is a hash of the bearer
   * token.
   *
   * @param counted - who the class counts
   * @param headers - the request's headers
   * @param sessionCookie - the name of the session cookie
   * @returns the counter key
   */
  public async keyFor(
    counted: Counted,
    headers: Headers,
    sessionCookie?: string,
  ): Promise<string> {
    if (counted === 'person') {
      const session =
        sessionCookie === undefined
          ? undefined
          : this.cookieValue(headers, sessionCookie);
      return session
        ? `p:${await this.digest(session)}`
        : `a:${this.addresses.callerSubject(headers)}`;
    }
    if (counted === 'token') {
      const token = BEARER_HEADER.exec(headers.get('authorization') ?? '')?.[1];
      return token
        ? `t:${await this.digest(token)}`
        : `a:${this.addresses.callerSubject(headers)}`;
    }
    return `a:${this.addresses.callerSubject(headers)}`;
  }

  /**
   * A request's `name` cookie, if it has one.
   *
   * @param headers - the request's headers
   * @param name - the cookie name
   * @returns the cookie's value, if present
   */
  private cookieValue(headers: Headers, name: string): string | undefined {
    return headers
      .get('cookie')
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.slice(name.length + 1);
  }

  /**
   * The first 32 hex characters of the SHA-256 of `text`: a stable key that reveals nothing.
   *
   * @param text - what to hash
   * @returns 32 hex characters
   */
  private async digest(text: string): Promise<string> {
    const bytes = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(text),
    );
    return Buffer.from(bytes, 0, 16).toString('hex');
  }
}
