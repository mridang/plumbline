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
