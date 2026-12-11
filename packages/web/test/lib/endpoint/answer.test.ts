import { describe, expect, it } from '@jest/globals';

import { ApiError } from '@/lib/endpoint/error';
import { problemFor } from '@/lib/endpoint/answer';

describe('problemFor', () => {
  it('answers an ApiError with its own problem document', () => {
    expect(problemFor(ApiError.notFound('scan')).status).toBe(404);
  });

  it('answers anything else with a 500 problem document that says nothing of the cause', async () => {
    const res = problemFor(new Error('secret detail'));
    expect(res.status).toBe(500);
    expect(await res.text()).toBe(
      '{"type":"/problems/internal","title":"Internal server error","status":500,"detail":"Something went wrong."}',
    );
  });

  it('uses the given answer for anything that is not an ApiError', () => {
    const res = problemFor(
      'boom',
      () => new Response('custom', { status: 502 }),
    );
    expect(res.status).toBe(502);
  });
});
