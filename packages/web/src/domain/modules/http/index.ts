/**
 * @packageDocumentation
 *
 * The app's answers to the web shell: the cache rules, security headers and static files it hands to `WebShell`.
 */

export { USER_AGENT, identifiedFetch } from './outbound';
export { ensureOk } from './problem';
export { problemError } from './problem';
export { ProblemError } from './problem';
export { problemText } from './problem';
