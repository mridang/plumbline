import { describe, expect, it } from '@jest/globals';

import { AccessWindow } from '@/domain/modules/access/model';

const accessWindow = new AccessWindow();

describe('cutoffOf', () => {
  it('is the limit before now', () => {
    expect(accessWindow.cutoffOf(Date.parse('2026-01-02T00:00:00.000Z'))).toBe(
      '2026-01-01T12:00:00.000Z',
    );
  });
});
