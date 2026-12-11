import { describe, expect, it } from '@jest/globals';

import { SameOriginPolicy } from '@/domain/modules/identity/guards/same-origin';

const ORIGIN = 'https://chowdown.example';
const headers = (h: Record<string, string>) => new Headers(h);
const policy = new SameOriginPolicy(ORIGIN);

describe('SameOriginPolicy', () => {
  it('accepts a post the browser marks same-origin, even with Origin: null', () => {
    expect(
      policy.allows(
        headers({ 'sec-fetch-site': 'same-origin', origin: 'null' }),
      ),
    ).toBe(true);
  });

  it('refuses cross-site and same-site-but-different-origin posts', () => {
    expect(policy.allows(headers({ 'sec-fetch-site': 'cross-site' }))).toBe(
      false,
    );
    expect(policy.allows(headers({ 'sec-fetch-site': 'same-site' }))).toBe(
      false,
    );
  });

  it('trusts Sec-Fetch-Site over a forged-looking Origin', () => {
    expect(
      policy.allows(
        headers({ 'sec-fetch-site': 'cross-site', origin: ORIGIN }),
      ),
    ).toBe(false);
  });

  it('falls back to Origin when the browser sends no Sec-Fetch-Site', () => {
    expect(policy.allows(headers({ origin: ORIGIN }))).toBe(true);
    expect(policy.allows(headers({ origin: 'https://evil.example' }))).toBe(
      false,
    );
    expect(policy.allows(headers({}))).toBe(true);
  });
});
