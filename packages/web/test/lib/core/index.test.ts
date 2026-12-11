import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import type { ModelIssue } from '@/lib/core';

describe('the core barrel', () => {
  it('exports the model base, the error and the date codec', async () => {
    const core = await import('@/lib/core');
    expect(Object.keys(core)).toEqual(['Model', 'ModelError', 'isoDate']);
  });

  it('runs the example from its documentation', async () => {
    const { Model, ModelError, isoDate } = await import('@/lib/core');

    class Domain extends Model({
      id: z.uuid(),
      host: z.string(),
      checkedAt: isoDate,
    }) {
      public isSecure(): boolean {
        return this.host.endsWith('.example.com');
      }
    }

    const domain = Domain.parse({
      id: '0b6b2a3e-6a4e-4d8e-9d5a-2f1c7e9a4b10',
      host: 'app.example.com',
      checkedAt: '2026-12-11T09:30:00.000Z',
    });
    expect(domain.checkedAt.getUTCFullYear()).toBe(2026);
    expect(domain.isSecure()).toBe(true);
    expect(JSON.stringify(domain)).toBe(
      '{"id":"0b6b2a3e-6a4e-4d8e-9d5a-2f1c7e9a4b10","host":"app.example.com","checkedAt":"2026-12-11T09:30:00.000Z"}',
    );

    const issues = issuesOf(() =>
      Domain.parse({ id: 'not-a-uuid', host: 42, checkedAt: 'yesterday' }),
    );
    expect(issues.map((issue) => issue.path)).toEqual([
      'id',
      'host',
      'checkedAt',
    ]);

    /**
     * The issues of the ModelError a parse throws.
     *
     * @param parse - the parse that should fail
     * @returns the issues
     */
    function issuesOf(parse: () => void): readonly ModelIssue[] {
      try {
        parse();
      } catch (error) {
        if (error instanceof ModelError) {
          return error.issues;
        }
        throw error;
      }
      throw new Error('expected the parse to fail');
    }
  });
});
