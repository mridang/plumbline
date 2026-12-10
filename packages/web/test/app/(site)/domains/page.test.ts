import { describe, expect, it } from '@jest/globals';
import DomainsPage from '@/app/(site)/domains/page';

describe('DomainsPage', () => {
  it('leads to the dashboard, which is the list of domains now', () => {
    expect(() => DomainsPage()).toThrow(
      expect.objectContaining({
        digest: 'NEXT_REDIRECT;replace;/dashboard;307;',
      }),
    );
  });
});
