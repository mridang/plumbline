import { describe, expect, it } from '@jest/globals';

import { problemResponse } from '@/lib/endpoint/problem';

describe('problemResponse', () => {
  it('writes the members that are set, in the order the problem document has', async () => {
    const res = problemResponse({
      type: '/problems/x',
      title: 'X',
      status: 400,
      detail: 'Bad.',
      extra: { errors: ['a: no'] },
    });
    expect(await res.text()).toBe(
      '{"type":"/problems/x","title":"X","status":400,"detail":"Bad.","errors":["a: no"]}',
    );
  });

  it('leaves out an empty error list', async () => {
    const res = problemResponse({
      type: '/problems/x',
      title: 'X',
      status: 400,
      extra: { errors: [] },
    });
    expect(await res.text()).toBe(
      '{"type":"/problems/x","title":"X","status":400}',
    );
  });

  it('sends the extra headers alongside the fixed ones', () => {
    const res = problemResponse({
      type: '/problems/x',
      title: 'X',
      status: 429,
      extra: { headers: { 'Retry-After': '9' } },
    });
    expect(res.headers.get('retry-after')).toBe('9');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
