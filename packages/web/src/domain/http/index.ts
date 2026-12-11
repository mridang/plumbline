/**
 * @packageDocumentation
 *
 * The app's answers to the web shell: the cache rules, security headers and static files it hands to `WebShell`.
 */

export { APP_CACHE_CONTROL, APP_SECURITY, APP_FILES } from './protections';
export { USER_AGENT, identifiedFetch } from './outbound';
