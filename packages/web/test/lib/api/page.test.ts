import { describe, expect, it } from '@jest/globals';

import { pageOf } from '@/lib/api/page';
import { ApiError } from '@/lib/api/error';

describe('pageOf', () => {
  it('reads limit and defaults it to 20', () => {
    expect(pageOf(new URLSearchParams()).limit).toBe(20);
    expect(pageOf(new URLSearchParams('limit=7')).limit).toBe(7);
  });

  it('refuses a cursor this API did not hand out with a 400', () => {
    expect(() => pageOf(new URLSearchParams('cursor=not-a-cursor'))).toThrow(
      ApiError,
    );
  });

  it('cuts the page after the position the cursor names, in key then id order', () => {
    const items = [
      { key: 'a', id: '1' },
      { key: 'b', id: '1' },
      { key: 'b', id: '2' },
      { key: 'c', id: '1' },
    ];
    const first = pageOf(new URLSearchParams('limit=2')).slice(
      items,
      (item) => item,
    );
    expect(first.items.map((item) => item.id + item.key)).toEqual(['1a', '1b']);
    expect(first.next).toEqual({ key: 'b', id: '1' });
  });
});
