import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { respond } from '@/lib/api/output';

describe('respond', () => {
  it('sends the parsed output as JSON with 200', async () => {
    const res = respond(z.object({ id: z.string() }), { id: 'a', extra: 1 });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"id":"a"}');
  });

  it('answers 204 with no body when the output is undefined', async () => {
    const res = respond(z.void(), undefined);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('throws when the output does not match the schema', () => {
    expect(() => respond(z.object({ id: z.string() }), { id: 3 })).toThrow();
  });
});
