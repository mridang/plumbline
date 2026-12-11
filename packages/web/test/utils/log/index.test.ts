import { describe, expect, it } from '@jest/globals';

import * as log from '@/utils/log';

describe('the log barrel', () => {
  it('exports the three log helpers and the sink', () => {
    expect(typeof log.logInfo).toBe('function');
    expect(typeof log.logWarn).toBe('function');
    expect(typeof log.logError).toBe('function');
    expect(typeof log.errorMessage).toBe('function');
    expect(typeof log.sink).toBe('object');
  });
});
