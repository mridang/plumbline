import { describe, expect, it } from '@jest/globals';

import { errorMessage, logError, logInfo, logWarn, sink } from '@/utils/log';

describe('the log barrel', () => {
  it('exports the three log helpers and the sink', () => {
    expect(typeof logInfo).toBe('function');
    expect(typeof logWarn).toBe('function');
    expect(typeof logError).toBe('function');
    expect(typeof errorMessage).toBe('function');
    expect(typeof sink).toBe('object');
  });
});
