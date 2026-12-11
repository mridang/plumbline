import { describe, expect, it } from '@jest/globals';

import { ApiError } from '@/lib/endpoint/error';

describe('ApiError factories', () => {
  it('answers 401 for a caller who is not signed in', () => {
    expect(ApiError.unauthorized()).toMatchObject({
      status: 401,
      type: '/problems/unauthorized',
    });
  });

  it('answers 403 with the reason it gives', () => {
    expect(ApiError.forbidden('Not yours.')).toMatchObject({
      status: 403,
      detail: 'Not yours.',
    });
  });

  it('answers 404 naming what is missing', () => {
    expect(ApiError.notFound('domain').detail).toBe('No such domain.');
  });

  it('answers 400 with one line for each thing wrong', () => {
    expect(ApiError.badRequest('Bad.', ['a: no']).extra.errors).toEqual([
      'a: no',
    ]);
  });

  it('answers 429 with a Retry-After header', () => {
    expect(ApiError.rateLimited('Slow down.', 60).extra.headers).toEqual({
      'Retry-After': '60',
    });
  });

  it('answers 412 when the resource changed', () => {
    expect(ApiError.preconditionFailed().status).toBe(412);
  });

  it('answers 415 with the media type to send', () => {
    expect(ApiError.unsupportedMediaType('application/json').detail).toBe(
      'Send the request body as application/json.',
    );
  });
});

describe('ApiError.toResponse', () => {
  it('sends the problem document as application/problem+json', async () => {
    const res = ApiError.unauthorized().toResponse();
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe(
      '{"type":"/problems/unauthorized","title":"Unauthorized","status":401,"detail":"Sign in first."}',
    );
  });

  it('omits errors when there are none', async () => {
    const res = ApiError.badRequest('Bad.').toResponse();
    expect(await res.text()).toBe(
      '{"type":"/problems/bad-request","title":"Bad request","status":400,"detail":"Bad."}',
    );
  });

  it('sends the extra headers with the status', () => {
    const res = ApiError.rateLimited('Slow.', 5).toResponse();
    expect(res.headers.get('retry-after')).toBe('5');
  });
});
