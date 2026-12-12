import { describe, expect, it } from '@jest/globals';
import { STALE_CHECK_MS, stateOf } from '@/domain/modules/domains/standing';

const NOW = Date.parse('2026-01-01T00:10:00.000Z');

describe('stateOf', () => {
  const row = (over: Partial<Parameters<typeof stateOf>[0]> = {}) => ({
    checking_since: null,
    errors: 0,
    warnings: 0,
    reachable: 1,
    ...over,
  });

  it('is running while a recent check is under way', () => {
    expect(
      stateOf(row({ checking_since: new Date(NOW - 1000).toISOString() }), NOW),
    ).toBe('running');
  });

  it('does not wait for a check that began long ago and never ended', () => {
    expect(
      stateOf(
        row({
          checking_since: new Date(NOW - STALE_CHECK_MS - 1).toISOString(),
        }),
        NOW,
      ),
    ).toBe('ok');
  });

  it('tells apart every other state', () => {
    expect(stateOf(row({ errors: null }), NOW)).toBe('unchecked');
    expect(stateOf(row({ errors: null, reachable: 0 }), NOW)).toBe(
      'unreachable',
    );
    expect(stateOf(row({ reachable: 0 }), NOW)).toBe('unreachable');
    expect(stateOf(row({ errors: 1 }), NOW)).toBe('failing');
    expect(stateOf(row({ warnings: 1 }), NOW)).toBe('warning');
    expect(stateOf(row(), NOW)).toBe('ok');
  });
});
