/**
 * @packageDocumentation
 *
 * The plain-text documents this app publishes at its root, answered by the
 * shell (`lib/web/files/site.ts`): `llms.txt`, for assistants, and the
 * security policy that `security.txt` points researchers to. Both are plain
 * ASCII, since they are read by tools that guess the character set.
 */

import {
  BRAND_NAME,
  BRAND_URL,
  SECURITY_CONTACT,
  SECURITY_POLICY_URL,
} from '@/domain/shell/brand';
import type { SiteDocument } from '@/lib/web';

/** The `llms.txt`: what the site is and where an assistant should look. */
export const LLMS_TXT = `# ${BRAND_NAME}

> Plumbline checks a website against more than 250 rules: security headers, TLS, DNS and email, privacy, SEO, social cards and agent readiness. Type a domain and the checks run in the browser.

Plumbline is a web app at ${BRAND_URL}. Scanning needs no account and stores nothing; a person who signs in with Google can keep domains, choose their checks and keep their reports. It is also an MCP server at ${BRAND_URL}/mcp.

## Public pages

- [Scan page](${BRAND_URL}/): type a domain and see every check's outcome. A domain in the \`domain\` query parameter starts a scan straight away.

## Optional

- [Security contact](${BRAND_URL}/.well-known/security.txt): how to report a vulnerability.
- [Security policy](${SECURITY_POLICY_URL}): what to expect when you do.
`;

/** The security policy: how to report a vulnerability and what to expect. */
export const SECURITY_POLICY_TXT = `${BRAND_NAME} security policy

Report a vulnerability in ${BRAND_URL} by email to
${SECURITY_CONTACT.replace('mailto:', '')}. Please include what you found, the address or
request it affects, and the steps to reproduce it. Do not include other
people's data; a description of your own test is enough.

What to expect
- An acknowledgement within 5 days.
- A fix, or an honest answer about why there is none, within 90 days. You will
  be told when it is fixed, and credited if you want to be.
- No legal action against anyone who reports in good faith, follows this
  policy, and stops at proving the problem: do not degrade the service for
  others, and give a reasonable time to fix before you share the details.

In scope
- ${BRAND_URL} and its API, including the fetches it makes
  on a scan's behalf.

Out of scope
- Cloudflare's platform, and the third-party sites that are scanned.
- Denial of service by volume, spam, social engineering, and physical attacks.
- Missing headers or settings with no demonstrable impact.

This policy is also linked from ${BRAND_URL}/.well-known/security.txt
`;

/** The documents the shell serves, both open to other sites. */
export const SITE_DOCUMENTS: readonly SiteDocument[] = [
  {
    path: '/llms.txt',
    contentType: 'text/plain; charset=utf-8',
    body: LLMS_TXT,
    crossOriginResourcePolicy: 'cross-origin',
  },
  {
    path: new URL(SECURITY_POLICY_URL).pathname,
    contentType: 'text/plain; charset=utf-8',
    body: SECURITY_POLICY_TXT,
    cacheControl: 'public, max-age=86400',
    crossOriginResourcePolicy: 'cross-origin',
  },
];
