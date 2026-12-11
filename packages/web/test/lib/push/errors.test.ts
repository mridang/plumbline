import { describe, expect, it } from '@jest/globals';

import {
  InvalidSubscriptionError,
  InvalidVapidKeyError,
  PushError,
} from '@/lib/push/errors';

describe('push errors', () => {
  it('are all PushErrors and tell themselves apart by name', () => {
    const subscription = new InvalidSubscriptionError('bad key');
    const vapid = new InvalidVapidKeyError('bad vapid');
    expect(subscription).toBeInstanceOf(PushError);
    expect(vapid).toBeInstanceOf(PushError);
    expect(subscription).not.toBeInstanceOf(InvalidVapidKeyError);
    expect([new PushError('x').name, subscription.name, vapid.name]).toEqual([
      'PushError',
      'InvalidSubscriptionError',
      'InvalidVapidKeyError',
    ]);
    expect(subscription.message).toBe('bad key');
  });
});
