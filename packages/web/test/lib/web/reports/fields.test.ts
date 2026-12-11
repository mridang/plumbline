import { describe, expect, it } from '@jest/globals';

import { ReportFields } from '@/lib/web/reports/fields';

describe('ReportFields', () => {
  const fields = new ReportFields();

  it('takes a plain object as a record and refuses arrays and nulls', () => {
    expect(fields.isRecord({ a: 1 })).toBe(true);
    expect(fields.isRecord([1])).toBe(false);
    expect(fields.isRecord(null)).toBe(false);
  });

  it('takes the first name that holds text', () => {
    expect(
      fields.field(
        { 'blocked-uri': 'x', blockedURL: 'y' },
        'blockedURL',
        'blocked-uri',
      ),
    ).toBe('y');
  });

  it('skips a name that holds something other than text', () => {
    expect(
      fields.field(
        { blockedURL: 3, 'blocked-uri': 'z' },
        'blockedURL',
        'blocked-uri',
      ),
    ).toBe('z');
  });

  it('gives the empty string when no name holds text', () => {
    expect(fields.field({}, 'blockedURL')).toBe('');
  });
});
