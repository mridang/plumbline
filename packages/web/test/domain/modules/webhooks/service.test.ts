import { describe, expect, it } from '@jest/globals';

import { testServices } from '../../../helpers/graph';

describe('GithubDeliveryService', () => {
  it('has no webhook secret without the app’s settings', () => {
    expect(testServices().webhooks.secret).toBeUndefined();
  });
});
