import { describe, expect, it } from '@jest/globals';

import { BRAND_NAME, BRAND_URL, SECURITY_CONTACT } from '@/domain/shell/brand';
import {
  LLMS_TXT,
  SECURITY_POLICY_TXT,
  SITE_DOCUMENTS,
} from '@/domain/shell/http/documents';

/** Matches a blockquote line. */
const BLOCKQUOTE_LINE = /\n> .+/u;
/** Matches a level-two heading line. */
const H2_HEADING_LINE = /\n## .+/u;
/** Matches the "What to expect" text. */
const WHAT_TO_EXPECT = /What to expect/u;
/** Matches the "In scope" text. */
const IN_SCOPE = /In scope/u;
/** Matches the "Out of scope" text. */
const OUT_OF_SCOPE = /Out of scope/u;
/** Matches the "good faith" text. */
const GOOD_FAITH = /good faith/u;
/** Matches a character outside ASCII. */
const NON_ASCII = /[\u0080-\uFFFF]/u;

describe('LLMS_TXT', () => {
  /** The part before `## Optional`: what an assistant should read first. */
  const main = LLMS_TXT.split('\n## Optional', 1)[0] ?? '';

  it('follows the llms.txt shape: a title, a summary and sections of links', () => {
    expect(LLMS_TXT.startsWith(`# ${BRAND_NAME}\n`)).toBe(true);
    expect(LLMS_TXT).toMatch(BLOCKQUOTE_LINE);
    expect(LLMS_TXT).toMatch(H2_HEADING_LINE);
  });

  it('links only to this site, outside the Optional section', () => {
    const links = Array.from(
      main.matchAll(/\]\((https?:[^)]+)\)/gu),
      (m) => m[1]!,
    );
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.startsWith(`${BRAND_URL}/`)).toBe(true);
    }
  });

  it('points to the security contact and policy, under Optional', () => {
    const optional = LLMS_TXT.split('\n## Optional', 2)[1] ?? '';
    expect(optional).toContain(`${BRAND_URL}/.well-known/security.txt`);
    expect(optional).toContain(`${BRAND_URL}/security-policy.txt`);
  });
});

describe('SECURITY_POLICY_TXT', () => {
  it('names the app and its address', () => {
    expect(
      SECURITY_POLICY_TXT.startsWith(`${BRAND_NAME} security policy\n`),
    ).toBe(true);
    expect(SECURITY_POLICY_TXT).toContain(BRAND_URL);
  });

  it('says where to report, with the same contact security.txt gives', () => {
    expect(SECURITY_POLICY_TXT).toContain(
      SECURITY_CONTACT.replace('mailto:', ''),
    );
  });

  it('says what to expect, what is in scope and that good faith is safe', () => {
    expect(SECURITY_POLICY_TXT).toMatch(WHAT_TO_EXPECT);
    expect(SECURITY_POLICY_TXT).toMatch(IN_SCOPE);
    expect(SECURITY_POLICY_TXT).toMatch(OUT_OF_SCOPE);
    expect(SECURITY_POLICY_TXT).toMatch(GOOD_FAITH);
  });
});

describe('SITE_DOCUMENTS', () => {
  it('are ASCII, and served from the paths the other files link to', () => {
    expect(SITE_DOCUMENTS.map((d) => d.path)).toEqual([
      '/llms.txt',
      '/security-policy.txt',
    ]);
    for (const document of SITE_DOCUMENTS) {
      expect(document.body).not.toMatch(NON_ASCII);
    }
  });

  it('are open to other sites, and the policy is kept for a day', () => {
    for (const document of SITE_DOCUMENTS) {
      expect(document.crossOriginResourcePolicy).toBe('cross-origin');
    }
    expect(SITE_DOCUMENTS[0]?.cacheControl).toBeUndefined();
    expect(SITE_DOCUMENTS[1]?.cacheControl).toBe('public, max-age=86400');
  });
});
