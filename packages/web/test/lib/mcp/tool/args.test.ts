import { describe, expect, it } from '@jest/globals';
import { toolArgs } from '@/lib/mcp';

const collator = new Intl.Collator();

describe('stringArg', () => {
  it('trims a string and gives empty for anything else', () => {
    expect(toolArgs.stringArg('  hi ')).toBe('hi');

    expect(toolArgs.stringArg()).toBe('');
    expect(toolArgs.stringArg(5)).toBe('');
    expect(toolArgs.stringArg(null)).toBe('');
  });
});

describe('stringListArg', () => {
  it('takes one value or a list, splitting commas and dropping blanks', () => {
    expect(toolArgs.stringListArg('a, b')).toEqual(['a', 'b']);
    expect(toolArgs.stringListArg(['a', ' ', 'b,c'])).toEqual(['a', 'b', 'c']);

    expect(toolArgs.stringListArg()).toEqual([]);
  });

  it('counts numbers as strings and ignores other kinds of value', () => {
    expect(toolArgs.stringListArg([5, true, null, {}, 'x'])).toEqual([
      '5',
      'x',
    ]);
  });
});

describe('numberArg', () => {
  it('accepts numbers and numeric strings only', () => {
    expect(toolArgs.numberArg(5)).toBe(5);
    expect(toolArgs.numberArg(' 7 ')).toBe(7);
    expect(toolArgs.numberArg('')).toBeUndefined();
    expect(toolArgs.numberArg('abc')).toBeUndefined();
    expect(toolArgs.numberArg(Infinity)).toBeUndefined();
    expect(toolArgs.numberArg(null)).toBeUndefined();
  });
});

describe('limitArg', () => {
  it('defaults to 12 and keeps the limit between 1 and 50', () => {
    expect(toolArgs.limitArg()).toBe(12);
    expect(toolArgs.limitArg(0)).toBe(1);
    expect(toolArgs.limitArg(-4)).toBe(1);
    expect(toolArgs.limitArg(500)).toBe(50);
    expect(toolArgs.limitArg('7')).toBe(7);
  });

  it('rounds down to a whole number', () => {
    expect(toolArgs.limitArg(2.9)).toBe(2);
  });
});

describe('offsetArg', () => {
  it('defaults to the start and never goes below it', () => {
    expect(toolArgs.offsetArg()).toBe(0);
    expect(toolArgs.offsetArg(-5)).toBe(0);
    expect(toolArgs.offsetArg('abc')).toBe(0);
    expect(toolArgs.offsetArg(null)).toBe(0);
  });

  it('rounds down to a whole number', () => {
    expect(toolArgs.offsetArg(12)).toBe(12);
    expect(toolArgs.offsetArg('24')).toBe(24);
    expect(toolArgs.offsetArg(2.9)).toBe(2);
  });
});

describe('canonicalArguments', () => {
  it('keeps every argument as it is when the tool forgives nothing', () => {
    expect(toolArgs.canonicalArguments({ limit: 3, cursor: 'x' })).toEqual({
      limit: 3,
      cursor: 'x',
    });
  });

  it('renames an argument the tool knows by a looser name', () => {
    expect(
      toolArgs.canonicalArguments(
        { name: 'pie' },
        { aliases: { name: 'recipe' } },
      ),
    ).toEqual({ recipe: 'pie' });
  });

  it('leaves both alone when the call sends an alias and its canonical name', () => {
    expect(
      toolArgs.canonicalArguments(
        { name: 'pie', recipe: 'tart' },
        { aliases: { name: 'recipe' } },
      ),
    ).toEqual({ name: 'pie', recipe: 'tart' });
  });

  it('renames nothing the tool did not name, even a well-known slip', () => {
    expect(
      toolArgs.canonicalArguments(
        { diet: 'vegan' },
        { aliases: { name: 'recipe' } },
      ),
    ).toEqual({ diet: 'vegan' });
  });

  it('wraps one piece of text into the list the tool declared', () => {
    expect(
      toolArgs.canonicalArguments(
        { ingredients: '3 tomatoes and pasta' },
        { listsOfText: ['ingredients'] },
      ),
    ).toEqual({ ingredients: ['3 tomatoes and pasta'] });
  });

  it('leaves a list that is already a list, and any other value, for the check to judge', () => {
    expect(
      toolArgs.canonicalArguments(
        { ingredients: ['a'], limit: '5' },
        { listsOfText: ['ingredients'] },
      ),
    ).toEqual({ ingredients: ['a'], limit: '5' });
  });

  it('renames before wrapping, so an alias of a list argument is wrapped too', () => {
    expect(
      toolArgs.canonicalArguments(
        { items: 'tomatoes' },
        { aliases: { items: 'ingredients' }, listsOfText: ['ingredients'] },
      ),
    ).toEqual({ ingredients: ['tomatoes'] });
  });

  it('carries a key called __proto__ as an ordinary property', () => {
    const parsed: unknown = JSON.parse('{"__proto__": 1, "name": "x"}');
    const args: Readonly<Record<string, unknown>> =
      typeof parsed === 'object' && parsed !== null
        ? Object.fromEntries(Object.entries(parsed))
        : {};
    const result = toolArgs.canonicalArguments(args);
    expect(
      Object.keys(result).toSorted((a, b) => collator.compare(a, b)),
    ).toEqual(['__proto__', 'name']);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });
});
