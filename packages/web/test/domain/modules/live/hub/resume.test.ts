import { describe, expect, test } from '@jest/globals';
import { SseResume } from '@/domain/modules/live/hub/resume';

describe('SseResume.parse', () => {
  test.each([
    ['12', undefined, 12],
    [null, '5', 5],
    ['3', '9', 3],
    ['abc', '9', 9],
    [undefined, undefined, null],
    ['-1', 'x', null],
    [' 4 ', null, 4],
  ])('parses resume from %p and %p as %p', (header, query, expected) => {
    expect(new SseResume().parse(header, query)).toBe(expected);
  });
});
