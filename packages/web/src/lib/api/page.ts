/**
 * @packageDocumentation
 *
 * The page a list asks for: `?limit` (up to 100, 20 by default) and `?cursor`,
 * the position the previous page ended on. A cursor this API did not hand out is
 * a 400.
 */

import { ApiError } from './error';
import { paging } from './paging';
import type { CursorPosition, Slice } from './paging';

/**
 * Order two texts as code points, so the cursor order never depends on a collator.
 *
 * @param a - the first text
 * @param b - the second text
 * @returns negative, zero or positive
 */
function order(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  // eslint-disable-next-line sonarjs/strings-comparison -- text is ordered by code point on purpose: the cursor order must not depend on a collator
  return a < b ? -1 : 1;
}

/**
 * Order two places in a list by key, then id.
 *
 * @param a - the first place
 * @param b - the second place
 * @returns negative, zero or positive
 */
export function byPosition(a: CursorPosition, b: CursorPosition): number {
  return order(a.key, b.key) || order(a.id, b.id);
}

/** The page asked for. */
export interface PageRequest {
  /** How many items the page holds. */
  readonly limit: number;
  /** Where the page starts after; absent for the first page. */
  readonly after?: CursorPosition;
  /**
   * Cut the page out of a list that is already sorted. `position` gives an
   * item's place in the order; `compare` orders two places the same way the list
   * is sorted (by key, then id, as text, unless given).
   */
  readonly slice: <T>(
    sorted: readonly T[],
    position: (item: T) => CursorPosition,
    compare?: (a: CursorPosition, b: CursorPosition) => number,
  ) => Slice<T>;
}

/**
 * Read the page asked for from a query string.
 *
 * @param query - the query parameters
 * @returns the page
 */
export function pageOf(query: URLSearchParams): PageRequest {
  const limit = paging.parseLimit(query.get('limit'));
  const cursor = query.get('cursor');
  const after = cursor === null ? undefined : paging.decodeCursor(cursor);
  if (cursor !== null && !after) {
    throw ApiError.badRequest('cursor: not one this API handed out.');
  }
  return {
    limit,
    ...(after ? { after } : {}),
    slice: (sorted, position, compare = byPosition) =>
      paging.sliceAfter(sorted, position, compare, after, limit),
  };
}
