import { describe, expect, it } from '@jest/globals';

import { BRAND_URL, SECURITY_POLICY_URL } from '@/domain/shell/brand';
import { APP_FILES } from '@/domain/shell/http/protections';

/** Matches a mailto contact address. */
const MAILTO_CONTACT_PATTERN = /^mailto:.+@.+/u;

describe('SecurityTxt', () => {
  const now = new Date('2026-10-18T00:00:00Z');
  const lines = APP_FILES.security.text(now).trim().split('\n');
  const field = (name: string) =>
    lines.find((l) => l.startsWith(`${name}:`))?.slice(name.length + 2);

  it('has the one field the standard requires, a contact', () => {
    expect(field('Contact')).toMatch(MAILTO_CONTACT_PATTERN);
  });

  it('expires half a year after it is made, in ISO 8601', () => {
    expect(field('Expires')).toBe('2027-04-16T00:00:00.000Z');
  });

  it('expires less than a year ahead, as RFC 9116 recommends', () => {
    const expires = new Date(field('Expires') ?? '');
    const year = 365 * 24 * 60 * 60 * 1000;
    expect(APP_FILES.security.validDays).toBeLessThan(365);
    expect(expires.getTime() - now.getTime()).toBeLessThan(year);
    expect(expires.getTime()).toBeGreaterThan(now.getTime());
  });

  it('names its own canonical address', () => {
    expect(field('Canonical')).toBe(`${BRAND_URL}/.well-known/security.txt`);
  });

  it('points at a disclosure policy on this site, not at the privacy notice', () => {
    expect(field('Policy')).toBe(SECURITY_POLICY_URL);
    expect(field('Policy')?.startsWith(`${BRAND_URL}/`)).toBe(true);
    expect(field('Policy')).not.toContain('/privacy');
  });

  it('ends with a newline', () => {
    expect(APP_FILES.security.text(now).endsWith('\n')).toBe(true);
  });
});
