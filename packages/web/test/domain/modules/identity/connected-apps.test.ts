import { describe, expect, it } from '@jest/globals';

import { ConnectedAppAccess } from '@/domain/modules/identity/connected-apps';

const connectedAppAccess = new ConnectedAppAccess();

describe('accessLabel', () => {
  it('says an app with the write scope can edit', () => {
    expect(
      connectedAppAccess.accessLabel(['checks:read', 'checks:write']),
    ).toBe('Can edit');
  });

  it('says an app with only the read scope is read only', () => {
    expect(connectedAppAccess.accessLabel(['checks:read'])).toBe('Read only');
  });

  it('says how many installs there are when there is more than one', () => {
    expect(connectedAppAccess.accessLabel(['checks:write'], 2)).toBe(
      'Can edit (2 installs)',
    );
    expect(connectedAppAccess.accessLabel(['checks:read'], 3)).toBe(
      'Read only (3 installs)',
    );
    expect(connectedAppAccess.accessLabel(['checks:write'], 1)).toBe(
      'Can edit',
    );
  });

  it('treats an app with no scopes as read only', () => {
    expect(connectedAppAccess.accessLabel([])).toBe('Read only');
  });
});
