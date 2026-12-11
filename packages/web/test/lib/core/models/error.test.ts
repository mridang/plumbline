import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { ModelError } from '@/lib/core';

const LINE_BREAK = /\n/u;

/**
 * The issues Zod reports for a value that does not match `schema`.
 *
 * @param schema - the schema to check against
 * @param value - the value that should fail
 * @returns the issues Zod reported
 */
function issuesOf(schema: z.ZodType, value: unknown): z.core.$ZodIssue[] {
  const result = schema.safeParse(value);
  if (result.success) {
    throw new Error('expected the value to fail');
  }
  return [...result.error.issues];
}

describe('ModelError', () => {
  it('is an Error named ModelError', () => {
    const error = new ModelError('Domain', issuesOf(z.string(), 1));
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ModelError');
  });

  it('names the model in its message', () => {
    const error = new ModelError('Domain', issuesOf(z.string(), 1));
    expect(error.message.startsWith('Domain is invalid:')).toBe(true);
  });

  it('puts each problem on its own line of the message', () => {
    const schema = z.object({ host: z.string(), port: z.number() });
    const error = new ModelError(
      'Server',
      issuesOf(schema, { host: 1, port: 'x' }),
    );
    expect(error.message.split(LINE_BREAK)).toHaveLength(3);
  });

  it('gives each problem its field path and message', () => {
    const issues = issuesOf(z.object({ host: z.string() }), { host: 1 });
    const error = new ModelError('Domain', issues);
    expect(error.issues).toEqual([
      { path: 'host', message: issues[0]?.message },
    ]);
  });

  it('joins a nested path with dots', () => {
    const schema = z.object({ owner: z.object({ login: z.string() }) });
    const error = new ModelError(
      'Repo',
      issuesOf(schema, { owner: { login: 1 } }),
    );
    expect(error.issues.map((issue) => issue.path)).toEqual(['owner.login']);
  });

  it('writes (root) for a problem with the whole value', () => {
    const error = new ModelError('Domain', issuesOf(z.string(), 1));
    expect(error.issues.map((issue) => issue.path)).toEqual(['(root)']);
  });

  it('keeps every problem, not only the first', () => {
    const schema = z.object({ a: z.string(), b: z.string(), c: z.string() });
    const error = new ModelError('Abc', issuesOf(schema, {}));
    expect(error.issues).toHaveLength(3);
  });
});
