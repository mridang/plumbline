import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { checked } from '@/lib/endpoint/check';
import { ApiError } from '@/lib/endpoint/error';

const Widget = z.object({ name: z.string(), size: z.number() });

/**
 * The refusal a check made. The check must refuse.
 *
 * @param run - the check
 * @returns the refusal
 */
function refusalOf(run: () => void): ApiError {
  try {
    run();
  } catch (error) {
    if (error instanceof ApiError) {
      return error;
    }
    throw error;
  }
  throw new Error('the check passed');
}

describe('checked', () => {
  it('returns the parsed value and removes members the schema does not name', () => {
    expect(
      checked(Widget, { name: 'a', size: 1, extra: true }, 'body'),
    ).toEqual({
      name: 'a',
      size: 1,
    });
  });

  it('lists each problem as path: message for a body', () => {
    const refusal = refusalOf(() => checked(Widget, { name: 1 }, 'body'));
    expect(refusal.extra.errors).toEqual([
      'name: Invalid input: expected string, received number',
      'size: Invalid input: expected number, received undefined',
    ]);
  });

  it('gives a body refusal the request-not-valid detail', () => {
    expect(refusalOf(() => checked(Widget, {}, 'body')).detail).toBe(
      'The request is not valid.',
    );
  });

  it('gives a query refusal its problems joined on one line and no list', () => {
    const refusal = refusalOf(() => checked(Widget, {}, 'query'));
    expect(refusal.detail).toContain('name: ');
    expect(refusal.extra.errors).toBeUndefined();
  });

  it('names a problem at the root of the schema as value', () => {
    expect(
      refusalOf(() => checked(z.string(), {}, 'body')).extra.errors,
    ).toEqual(['value: Invalid input: expected string, received object']);
  });
});
