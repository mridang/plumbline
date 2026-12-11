import { describe, expect, it } from '@jest/globals';

import { ReportText } from '@/lib/web/reports/text';

describe('ReportText', () => {
  const text = new ReportText();

  it('gives the empty string for something that is not text', () => {
    expect(text.short(42, 10)).toBe('');
  });

  it('cuts text to the limit', () => {
    expect(text.short('abcdefghij', 4)).toBe('abcd');
  });

  it('turns control characters and runs of space into single spaces', () => {
    expect(text.short('a\nb\tc   d', 20)).toBe('a b c d');
  });

  it('keeps the path of an address and nothing else', () => {
    expect(text.pathOf('https://site.test/a/b?x=1#frag')).toBe('/a/b');
  });

  it('gives the empty string for something that is not an address', () => {
    expect(text.pathOf('not an address')).toBe('');
  });
});
