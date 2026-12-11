import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { Model, isoDate, ModelError } from '@/lib/core';
import type { ModelIssue } from '@/lib/core';

const ID = '0b6b2a3e-6a4e-4d8e-9d5a-2f1c7e9a4b10';
const WHEN = '2026-12-11T09:30:00.000Z';
const EXAMPLE = /^Domain is invalid:/u;

/** A model with a method, a date field and an id. */
class Domain extends Model({
  id: z.uuid(),
  host: z.string(),
  checkedAt: isoDate,
}) {
  /** @returns true for hosts under example.com */
  public isSecure(): boolean {
    return this.host.endsWith('.example.com');
  }
}

const valid = { id: ID, host: 'app.example.com', checkedAt: WHEN };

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

describe('Model', () => {
  it('parses data into an instance of the subclass', () => {
    expect(Domain.parse(valid)).toBeInstanceOf(Domain);
  });

  it('keeps the declared fields and the methods of the subclass', () => {
    const domain = Domain.parse(valid);
    expect([domain.id, domain.host, domain.isSecure()]).toEqual([
      ID,
      'app.example.com',
      true,
    ]);
  });

  it('gives a date field as a Date at the instant the string names', () => {
    expect(Domain.parse(valid).checkedAt.getTime()).toBe(Date.parse(WHEN));
  });

  it('freezes the instance, so a write throws at run time', () => {
    const domain = Domain.parse(valid);
    expect(Object.isFrozen(domain)).toBe(true);
    expect(() => {
      (domain as { host: string }).host = 'other.example.com';
    }).toThrow(TypeError);
  });

  it('drops fields the definition does not declare', () => {
    expect('extra' in Domain.parse({ ...valid, extra: 1 })).toBe(false);
  });

  it('gives the wire form from toJSON', () => {
    expect(JSON.stringify(Domain.parse(valid))).toBe(JSON.stringify(valid));
  });

  it('reads back what toJSON wrote', () => {
    const domain = Domain.parse(valid);
    const text = JSON.stringify(domain);
    const again = Domain.parse(JSON.parse(text));
    expect(again.checkedAt.getTime()).toBe(domain.checkedAt.getTime());
  });

  it('exposes a schema that describes the wire form as JSON Schema', () => {
    const json = z.toJSONSchema(Domain.schema, { io: 'input' });
    expect(json.properties).toMatchObject({
      id: { type: 'string', format: 'uuid' },
      host: { type: 'string' },
      checkedAt: { type: 'string', format: 'date-time' },
    });
  });

  it('lists every wrong field in one ModelError', () => {
    const issues = issuesOf(() =>
      Domain.parse({ id: 'not-a-uuid', host: 42, checkedAt: 'yesterday' }),
    );
    expect(issues.map((issue) => issue.path)).toEqual([
      'id',
      'host',
      'checkedAt',
    ]);
  });

  it('reports a field that is null by its name', () => {
    const issues = issuesOf(() => Domain.parse({ ...valid, host: null }));
    expect(issues).toEqual([expect.objectContaining({ path: 'host' })]);
  });

  it('reports data that is not an object at the root', () => {
    const issues = issuesOf(() => Domain.parse('example.com'));
    expect(issues).toEqual([expect.objectContaining({ path: '(root)' })]);
  });

  it('names the model in the message', () => {
    expect(() => Domain.parse(null)).toThrow(EXAMPLE);
  });

  it('rejects a field access that the definition does not declare', () => {
    const domain = Domain.parse(valid);
    // @ts-expect-error the definition has no field named hots
    expect(domain.hots).toBeUndefined();
  });

  it('rejects a write to a field at compile time', () => {
    const domain = Domain.parse(valid);
    // @ts-expect-error fields are readonly
    expect(() => (domain.host = 'other.example.com')).toThrow(TypeError);
  });

  it('rejects construction with new at compile time', () => {
    // @ts-expect-error instances are made by parse, not by new
    expect(() => new Domain(valid)).toThrow(TypeError);
    // @ts-expect-error instances are made by parse, not by new
    expect(() => new Domain()).toThrow(TypeError);
  });

  it('lets a subclass field read the parsed fields', () => {
    class Labelled extends Model({ host: z.string() }) {
      public readonly label = this.host.toUpperCase();
    }
    expect(Labelled.parse({ host: 'a.example' }).label).toBe('A.EXAMPLE');
  });

  it('refuses construction with new at run time, skipping the check', () => {
    expect(() => {
      Reflect.construct(Domain, [valid]);
    }).toThrow('Make a Domain with parse(), not new');
  });
});

describe('a strict model', () => {
  class Empty extends Model({}, { strict: true }) {}

  it('refuses a field it does not declare', () => {
    expect(() => Empty.parse({ extra: 1 })).toThrow(ModelError);
  });

  it('accepts the empty object', () => {
    expect(Empty.parse({}).toJSON()).toEqual({});
  });
});
