import { describe, expect, it } from '@jest/globals';

import { accessLabel } from '@/domain/modules/identity/connected-apps';

describe('accessLabel', () => {
  it('says an app with the write scope can edit', () => {
    expect(accessLabel(['checks:read', 'checks:write'])).toBe('Can edit');
  });

  it('says an app with only the read scope is read only', () => {
    expect(accessLabel(['checks:read'])).toBe('Read only');
  });

  it('says how many installs there are when there is more than one', () => {
    expect(accessLabel(['checks:write'], 2)).toBe('Can edit (2 installs)');
    expect(accessLabel(['checks:read'], 3)).toBe('Read only (3 installs)');
    expect(accessLabel(['checks:write'], 1)).toBe('Can edit');
  });

  it('treats an app with no scopes as read only', () => {
    expect(accessLabel([])).toBe('Read only');
  });
});
