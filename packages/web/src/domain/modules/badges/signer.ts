/**
 * @packageDocumentation
 *
 * The signed address of a repository's badge. The badge is public, but only
 * the address the app handed out serves it, so a repository's score is not
 * readable by guessing names. The signature is the first 20 hex digits of an
 * HMAC of the repository name, so it is short enough for a README.
 */

import { timingSafeEqual } from 'node:crypto';

/** How many hex digits of the signature the address carries. */
const LENGTH = 20;

/** Signs and checks the addresses of repositories' badges. */
export class BadgeSigner {
  readonly #secret: string;

  /**
   * Make the signer.
   *
   * @param secret - the app's signing secret
   */
  public constructor(secret: string) {
    this.#secret = secret;
  }

  /**
   * The signature for a repository.
   *
   * @param repo - the repository, as `owner/name`
   * @returns the signature, as hex
   */
  public async sign(repo: string): Promise<string> {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(this.#secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const mac = await crypto.subtle.sign(
      'HMAC',
      key,
      new TextEncoder().encode(`badge:${repo.toLowerCase()}`),
    );
    return Buffer.from(mac).toString('hex').slice(0, LENGTH);
  }

  /**
   * Whether a signature is the one for a repository, compared in constant time.
   *
   * @param repo - the repository, as `owner/name`
   * @param signature - the signature from the address
   * @returns whether it matches
   */
  public async verify(repo: string, signature: string): Promise<boolean> {
    const expected = Buffer.from(await this.sign(repo));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /**
   * The address of a repository's badge.
   *
   * @param repo - the repository, as `owner/name`
   * @returns the path
   */
  public async path(repo: string): Promise<string> {
    return `/badge/${repo}/${await this.sign(repo)}.svg`;
  }
}
