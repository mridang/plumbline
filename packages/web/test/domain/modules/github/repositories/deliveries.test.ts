import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';
import { DeliveryRepository } from '@/domain/modules/github/repositories/deliveries';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteD1 } from '../../../../helpers/db/sqlite-d1';

const repository = () =>
  new DeliveryRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));

describe('claimDelivery', () => {
  it('accepts a delivery once', async () => {
    const deliveries = repository();
    expect([
      await deliveries.claimDelivery('d1'),
      await deliveries.claimDelivery('d1'),
    ]).toEqual([true, false]);
    expect(await deliveries.claimDelivery('d2')).toBe(true);
  });

  it('forgets a delivery after a week', async () => {
    const deliveries = repository();
    await deliveries.claimDelivery('old', new Date('2026-01-01T00:00:00Z'));
    expect(
      await deliveries.claimDelivery('old', new Date('2026-01-09T00:00:00Z')),
    ).toBe(true);
  });
});
