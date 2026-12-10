/**
 * @packageDocumentation
 *
 * The primitives for cursor-paginated list endpoints. The cursor is an opaque
 * url-safe token a client passes back unchanged; inside it is the sort key and
 * id of the last item on the previous page, so the next page starts right after
 * it even if items were added or removed meanwhile.
 *
 * These are the pure pieces a handler uses to compute a page: validate the
 * `limit`, decode an incoming cursor, and slice the next page off a sorted
 * list. The controller turns the resulting {@link Slice} into the wire body
 * (`{ self, next, items }`) and its links — see the `page` result in
 * `./results` — so the URL building lives in one place, not here.
 */

import { base64 } from '@/utils/base64';
import { ApiError } from './error';

/**
 * The default page size when the client asks for none.
 *
 * @public
 */
export const DEFAULT_LIMIT = 20;

/**
 * The largest page a client may ask for.
 *
 * @public
 */
export const MAX_LIMIT = 100;

/**
 * Where a page starts after: the sort key and id of the previous page's last item.
 *
 * @public
 */
export interface CursorPosition {
  /** The sort key of the last item. */
  readonly key: string;
  /** The identifier of the last item. */
  readonly id: string;
}

/**
 * One page of already-sorted items, with the position of the last when more follow.
 *
 * @public
 */
export interface Slice<T> {
  /** The items on this page. */
  readonly items: readonly T[];
  /** Position of the last item, when more follow. */
  readonly next?: CursorPosition;
}

/**
 * The pieces a handler uses to compute a cursor-paginated page.
 *
 * @public
 */
export class CursorPaging {
  /**
   * Encode a position as an opaque url-safe token.
   *
   * @param position - where the next page starts
   * @returns the opaque url-safe cursor token
   */
  public encodeCursor(position: CursorPosition): string {
    const json = JSON.stringify([position.key, position.id]);
    return base64.encodeUrl(new TextEncoder().encode(json));
  }

  /**
   * Decode a cursor, or `undefined` if it is not one we issued.
   *
   * @param cursor - the token a client passed back
   * @returns the position the token names, or `undefined` when it is not one we issued
   */
  public decodeCursor(cursor: string): CursorPosition | undefined {
    try {
      const bytes = base64.decodeUrl(cursor);
      const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (
        Array.isArray(parsed) &&
        parsed.length === 2 &&
        typeof parsed[0] === 'string' &&
        typeof parsed[1] === 'string'
      ) {
        return { key: parsed[0], id: parsed[1] };
      }
    } catch {
      // Not a token we issued; treated as no cursor.
    }
    return undefined;
  }

  /**
   * The validated `limit` query parameter.
   *
   * @param raw - the `limit` query parameter, or `null` when absent
   * @param fallback - what to use when there is nothing better
   * @returns the limit
   * @throws {ApiError} a 400 for a bad one
   */
  public parseLimit(
    raw: string | null,
    fallback: number = DEFAULT_LIMIT,
  ): number {
    if (raw === null) {
      return fallback;
    }
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > MAX_LIMIT) {
      throw ApiError.badRequest(
        `limit must be a whole number from 1 to ${MAX_LIMIT}.`,
      );
    }
    return n;
  }

  /**
   * Take the page that follows `after` from a sorted list. `positionOf` reads
   * an item's cursor position; `compare` orders two positions the same way the
   * list is sorted.
   *
   * @param sorted - the items, already sorted
   * @param positionOf - reads an item's cursor position
   * @param compare - orders two cursor positions
   * @param after - the position to start after
   * @param limit - how many items a page holds
   * @returns the page, with the position of its last item when more follow
   */
  public sliceAfter<T>(
    sorted: readonly T[],
    positionOf: (item: T) => CursorPosition,
    compare: (a: CursorPosition, b: CursorPosition) => number,
    after: CursorPosition | undefined,
    limit: number,
  ): Slice<T> {
    const rest = after
      ? sorted.filter((item) => compare(positionOf(item), after) > 0)
      : sorted;
    const items = rest.slice(0, limit);
    const last = items.at(-1);
    const next = rest.length > limit && last ? positionOf(last) : undefined;
    return { items, next };
  }
}

/**
 * The cursor paging the API uses.
 *
 * @public
 */
export const paging = new CursorPaging();
