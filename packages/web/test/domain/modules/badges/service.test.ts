import { describe, expect, it } from '@jest/globals';

import { testServices } from '../../../helpers/graph';

describe('BadgeService', () => {
  const { badges } = testServices({ SESSION_SECRET: 'secret' });

  it('signs the path of a badge and verifies only its own signature', async () => {
    const signature = await badges.sign('acme/site');
    expect(await badges.path('acme/site')).toContain(signature);
    expect(await badges.verify('acme/site', signature)).toBe(true);
    expect(await badges.verify('acme/other', signature)).toBe(false);
  });

  it('draws a badge that says a repository has not been checked when it has no sites', () => {
    expect(badges.image([])).toContain('not checked');
  });
});
