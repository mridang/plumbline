/**
 * @packageDocumentation
 *
 * The browser's protections against script injection and framing: the Content
 * Security Policy and where its violation reports go. {@link ContentSecurityPolicy}
 * writes the policy for each page, with the response's nonce in it, and
 * {@link ReportingEndpoints} names the place browsers send reports to, so the
 * policy and the `Reporting-Endpoints` header always agree.
 *
 * The folder holds `csp.ts` (the policy), `reporting.ts` (the report endpoints)
 * and the options the policy is built from.
 *
 * @example
 * ```ts
 * import { ContentSecurityPolicy, ReportingEndpoints } from '@/lib/web/policy';
 *
 * const reporting = new ReportingEndpoints('/reports');
 * const policy = new ContentSecurityPolicy({ reporting, imgSources: ['https://img.example.com'] });
 * const header = policy.buildFor(nonce, '/');
 * ```
 */

export { ContentSecurityPolicy } from './csp';
export type { ContentSecurityPolicyOptions, CspSurface } from './csp';
export { ReportingEndpoints } from './reporting';
