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
 * import { identifiedFetch } from '@/domain/modules/http';
 * const response = await identifiedFetch(url);
 * ```
 */

export { USER_AGENT, identifiedFetch } from './outbound';
export { ensureOk } from './problem';
export { problemError } from './problem';
export { ProblemError } from './problem';
export { problemText } from './problem';
