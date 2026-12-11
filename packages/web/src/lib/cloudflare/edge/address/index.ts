/**
 * @packageDocumentation
 *
 * Works out who a request comes from, so the edge limiter can count each caller
 * on its own. {@link AddressResolver} is the interface, with two parts: the
 * caller's subject from the request headers, and the network part of an address
 * (an IPv6 address counts as its `/64` prefix, since one network is handed a whole
 * `/64`). {@link ClientAddress} is the implementation. It reads the caller from
 * `CF-Connecting-IP`, then the first hop of `X-Forwarded-For`, and otherwise uses
 * the unknown subject.
 *
 * ```ts
 * import { ClientAddress } from '@/lib/cloudflare/edge/address';
 *
 * const resolver = new ClientAddress();
 * const subject = resolver.callerSubject(request.headers);
 * ```
 */

export { ClientAddress } from './client';
export type { AddressResolver } from './resolver';
