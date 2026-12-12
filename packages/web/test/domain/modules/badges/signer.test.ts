import { describe, expect, it } from '@jest/globals';

import { BadgeSigner } from '@/domain/modules/badges/signer';

/** Matches a lowercase hexadecimal string of 20 characters. */
const HEX_20_PATTERN = /^[0-9a-f]{20}$/u;

describe('sign and verify', () => {
  it('gives the same signature for the same repository whatever the case', async () => {
    expect(await new BadgeSigner('s').sign('Acme/Site')).toBe(
      await new BadgeSigner('s').sign('acme/site'),
    );
  });

  it('gives each repository and each secret its own signature', async () => {
    const one = await new BadgeSigner('s').sign('acme/site');
    expect(await new BadgeSigner('s').sign('acme/other')).not.toBe(one);
    expect(await new BadgeSigner('t').sign('acme/site')).not.toBe(one);
    expect(one).toMatch(HEX_20_PATTERN);
  });

  it('accepts its own signature and nothing else', async () => {
    const signature = await new BadgeSigner('s').sign('acme/site');
    expect(await new BadgeSigner('s').verify('acme/site', signature)).toBe(
      true,
    );
    expect(
      await new BadgeSigner('s').verify('acme/site', signature.slice(1)),
    ).toBe(false);
    expect(await new BadgeSigner('s').verify('acme/site', '0'.repeat(20))).toBe(
      false,
    );
    expect(await new BadgeSigner('s').verify('acme/other', signature)).toBe(
      false,
    );
  });
});

describe('path', () => {
  it('names the repository and ends in the signature and .svg', async () => {
    expect(await new BadgeSigner('s').path('acme/site')).toBe(
      `/badge/acme/site/${await new BadgeSigner('s').sign('acme/site')}.svg`,
    );
  });
});
