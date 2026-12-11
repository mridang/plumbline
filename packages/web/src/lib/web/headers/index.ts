/**
 * @packageDocumentation
 *
 * The response headers every page and API answer carries, so that browsers
 * protect the person using the site. {@link SECURITY_HEADERS} is the default
 * list: no content sniffing, HTTPS only, no framing, no powerful features, and
 * a say in which other sites may embed the site. {@link SecurityHeaders} adds
 * that list (or the app's own) to a response, once, in one place, so a new route
 * cannot forget it. The folder also has `replace.ts`, the helper that sets a
 * header on a copy of a header list whatever the letter case of its name.
 *
 * @example
 * ```ts
 * import { SECURITY_HEADERS, SecurityHeaders } from '@/lib/web/headers';
 * import { ReportingEndpoints } from '@/lib/web/policy';
 *
 * const headers = new SecurityHeaders({
 *   reporting: new ReportingEndpoints('/reports'),
 *   headers: { ...SECURITY_HEADERS, 'X-Frame-Options': 'SAMEORIGIN' },
 * });
 * const secured = headers.apply(request, response);
 * ```
 */

export { SECURITY_HEADERS } from './defaults';
export { SecurityHeaders } from './headers';
export type { SecurityHeadersOptions } from './headers';
