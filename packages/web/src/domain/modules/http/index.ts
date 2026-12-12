/**
 * @packageDocumentation
 *
 * The app's answers to the web shell: the cache rules, security headers and static files it hands to `WebShell`.
 *
 * Other code imports this module only through this barrel, and gets the
 * instance from `services()`; no other module imports it.
 *
 * @example
 * ```ts
 * import { OutboundFetch } from '@/domain/modules/http';
 * const response = await new OutboundFetch().identifiedFetch(fetch)(url);
 * ```
 */

export { USER_AGENT, OutboundFetch } from './outbound';
export { ProblemError, ProblemResponses } from './problem';
