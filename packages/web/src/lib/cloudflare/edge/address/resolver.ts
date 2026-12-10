/**
 * @packageDocumentation
 *
 * What works out who a request comes from, as an interface.
 */

/**
 * Works out who a request comes from.
 *
 * @public
 */
export interface AddressResolver {
  /**
   * The rate-limit subject of a request's caller.
   *
   * @param headers - the headers
   * @returns the caller's rate-limit subject
   */
  callerSubject(headers: Headers): string;
  /**
   * The part of an address that identifies one network for rate limiting.
   *
   * @param address - an IP address
   * @returns the part of the address that identifies one network
   */
  subjectOf(address: string): string;
}
