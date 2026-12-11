import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { ApiError } from '@/lib/api';

const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number(),
  detail: z.string().optional(),
  errors: z.array(z.string()).optional(),
});

describe('ApiError.toResponse', () => {
  it('is an RFC 9457 problem document that is never stored', async () => {
    const res = new ApiError(
      503,
      '/problems/not-configured',
      'Not set up',
      'Nothing here yet.',
    ).toResponse();
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(Problem.parse(await res.json())).toEqual({
      type: '/problems/not-configured',
      title: 'Not set up',
      status: 503,
      detail: 'Nothing here yet.',
    });
  });

  it('lists what is wrong and sends extra headers when it has them', async () => {
    const res = new ApiError(400, '/problems/x', 'X', 'Bad.', {
      errors: ['a: wrong'],
      headers: { 'X-Hint': 'yes' },
    }).toResponse();
    expect(res.headers.get('x-hint')).toBe('yes');
    expect(Problem.parse(await res.json()).errors).toEqual(['a: wrong']);
  });

  it('leaves out an empty list of errors', async () => {
    const res = ApiError.badRequest('Bad.', []).toResponse();
    expect(Problem.parse(await res.json()).errors).toBeUndefined();
  });
});

describe('the named refusals', () => {
  it.each([
    ['unauthorized', ApiError.unauthorized(), 401, '/problems/unauthorized'],
    ['forbidden', ApiError.forbidden('No.'), 403, '/problems/forbidden'],
    ['notFound', ApiError.notFound('widget'), 404, '/problems/not-found'],
    ['badRequest', ApiError.badRequest('Bad.'), 400, '/problems/bad-request'],
    [
      'preconditionFailed',
      ApiError.preconditionFailed(),
      412,
      '/problems/precondition-failed',
    ],
    [
      'unsupportedMediaType',
      ApiError.unsupportedMediaType('application/json'),
      415,
      '/problems/unsupported-media-type',
    ],
    [
      'rateLimited',
      ApiError.rateLimited('Slow down.', 30),
      429,
      '/problems/rate-limited',
    ],
  ])('%s has its status and type', (_name, error, status, type) => {
    expect(error.status).toBe(status);
    expect(error.type).toBe(type);
  });

  it('says what was not found', () => {
    expect(ApiError.notFound('widget').detail).toBe('No such widget.');
  });

  it('tells a rate-limited caller when to come back', () => {
    const res = ApiError.rateLimited('Slow down.', 30).toResponse();
    expect(res.headers.get('retry-after')).toBe('30');
  });
});
