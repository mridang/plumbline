import { describe, expect, it } from '@jest/globals';

import { SubscriptionIds } from '@/lib/push';

const ids = new SubscriptionIds();

describe('SubscriptionIds.idFor', () => {
  it('is the lowercase hex SHA-256 of the endpoint', async () => {
    expect(await ids.idFor('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('SubscriptionIds.isValid', () => {
  it('accepts exactly 64 lowercase hex digits', async () => {
    expect(ids.isValid(await ids.idFor('https://a.test/1'))).toBe(true);
  });

  it.each(['', 'abc', 'F'.repeat(64), 'f'.repeat(65), `${'f'.repeat(63)}g`])(
    'refuses %j',
    (id) => {
      expect(ids.isValid(id)).toBe(false);
    },
  );
});

describe('SubscriptionIds.endpointFor', () => {
  it('finds the endpoint an id was made from', async () => {
    const id = await ids.idFor('https://b.test/2');
    expect(
      await ids.endpointFor(['https://a.test/1', 'https://b.test/2'], id),
    ).toBe('https://b.test/2');
  });

  it('finds nothing for an id nobody has', async () => {
    expect(
      await ids.endpointFor(['https://a.test/1'], 'f'.repeat(64)),
    ).toBeUndefined();
  });
});
