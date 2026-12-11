import { describe, expect, it } from '@jest/globals';

import { jsonObjectOf } from '@/lib/endpoint/body';

/**
 * A POST with the given body and media type.
 *
 * @param body - the body text
 * @param type - the content type
 * @returns the request
 */
function post(body: string, type = 'application/json'): Request {
  return new Request('https://app.example/api', {
    method: 'POST',
    headers: { 'content-type': type },
    body,
  });
}

describe('jsonObjectOf', () => {
  it('reads a JSON object, ignoring the charset parameter', async () => {
    const value = await jsonObjectOf(
      post('{"a":1}', 'application/json; charset=utf-8'),
    );
    expect(value).toEqual({ a: 1 });
  });

  it('refuses another media type with 415', async () => {
    await expect(jsonObjectOf(post('{}', 'text/plain'))).rejects.toMatchObject({
      status: 415,
    });
  });

  it('refuses a body that is not JSON', async () => {
    await expect(jsonObjectOf(post('{'))).rejects.toMatchObject({
      detail: 'The request body is not valid JSON.',
    });
  });

  it('refuses a JSON value that is not an object', async () => {
    await expect(jsonObjectOf(post('[1]'))).rejects.toMatchObject({
      detail: 'The body must be a JSON object.',
    });
  });

  it('refuses a body over the limit with 413 and the limit in KiB', async () => {
    const big = JSON.stringify({ a: 'x'.repeat(3000) });
    await expect(
      jsonObjectOf(post(big), { maxBytes: 2048 }),
    ).rejects.toMatchObject({
      status: 413,
      detail: 'The request body must be at most 2 KiB.',
    });
  });
});
