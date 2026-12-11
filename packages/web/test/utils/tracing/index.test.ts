import { beforeEach, describe, expect, it } from '@jest/globals';

import { stub } from '../../helpers/double';
import { installFakeTracing } from '../../helpers/tracing';

const fake = installFakeTracing();
const { errorContext, SpanErrorContext } = await import('@/utils/tracing');

beforeEach(() => {
  fake.reset();
});

/** An object with each key present and set to `undefined`. */
const unset = <K extends string>(...keys: K[]): Record<K, undefined> =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Record<K, undefined>, which the values it was built from or the checks around it establish
  Object.fromEntries(keys.map((key) => [key, undefined])) as Record<
    K,
    undefined
  >;

describe('ErrorContext.set', () => {
  it('sets strings, numbers and booleans on the active span', async () => {
    await errorContext.set({
      'user.id': 4,
      'auth.method': 'session',
      ok: true,
    });
    expect(fake.attributes).toEqual({
      'user.id': 4,
      'auth.method': 'session',
      ok: true,
    });
  });

  it('sets the attributes before it returns once the runtime has loaded', async () => {
    await errorContext.set({ warm: true });
    void errorContext.set({ at: 'once' });
    expect(fake.attributes['at']).toBe('once');
  });

  it('drops undefined values and anything that is not a plain value', async () => {
    await errorContext.set({
      ...unset('gone'),
      nan: Number.NaN,
      object: stub({ a: 1 }),
      kept: 'yes',
    });
    expect(fake.attributes).toEqual({ kept: 'yes' });
  });

  it('cuts long text', async () => {
    await errorContext.set({ long: 'x'.repeat(1000) });
    expect(String(fake.attributes['long'])).toHaveLength(256);
  });

  it('does nothing where there is no active span', async () => {
    fake.setActive(false);
    await expect(errorContext.set({ a: 1 })).resolves.toBeUndefined();
    expect(fake.attributes).toEqual({});
  });

  it('never throws, even when the span does', async () => {
    fake.setThrowing(true);
    await expect(errorContext.set({ a: 1 })).resolves.toBeUndefined();
  });
});

describe('ErrorContext.recordException', () => {
  it('records the exception on the active span', async () => {
    await errorContext.recordException('LoggedError', 'auth.callback.failed');
    expect(fake.exceptions).toEqual([
      { name: 'LoggedError', message: 'auth.callback.failed' },
    ]);
  });

  it('does nothing without an active span and never throws', async () => {
    fake.setActive(false);
    await expect(
      errorContext.recordException('A', 'b'),
    ).resolves.toBeUndefined();
    fake.setActive(true);
    fake.setThrowing(true);
    await expect(
      errorContext.recordException('A', 'b'),
    ).resolves.toBeUndefined();
  });
});

describe('without the Workers runtime (plain Node, tests)', () => {
  it('does nothing and does not throw', async () => {
    const bare = new SpanErrorContext({
      load: async () => null,
      peek: () => null,
    });
    await expect(bare.set({ a: 1 })).resolves.toBeUndefined();
    await expect(bare.recordException('A', 'b')).resolves.toBeUndefined();
    expect(fake.attributes).toEqual({});
  });
});
