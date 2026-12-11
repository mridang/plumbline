import { describe, expect, it } from '@jest/globals';

import { ReturnPathPolicy } from '@/domain/modules/identity/guards/return-path';

const policy = new ReturnPathPolicy();

describe('ReturnPathPolicy.sanitise', () => {
  it('allows a path on this site, with its query', () => {
    expect(policy.sanitise('/oauth/authorize?client_id=x&state=y')).toBe(
      '/oauth/authorize?client_id=x&state=y',
    );
    expect(policy.sanitise('/app')).toBe('/app');
  });

  it('refuses anything that could leave the site', () => {
    expect(policy.sanitise('https://evil.example')).toBeUndefined();
    expect(policy.sanitise('//evil.example')).toBeUndefined();
    expect(policy.sanitise(String.raw`/\evil.example`)).toBeUndefined();

    // eslint-disable-next-line no-script-url -- the test feeds a hostile script URL to prove it is refused
    expect(policy.sanitise('javascript:alert(1)')).toBeUndefined();
  });

  it('refuses control characters and empty values', () => {
    expect(policy.sanitise('/a\nb')).toBeUndefined();
    expect(policy.sanitise('')).toBeUndefined();
    expect(policy.sanitise(null)).toBeUndefined();

    expect(policy.sanitise()).toBeUndefined();
  });
});
