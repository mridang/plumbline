import { afterEach, beforeEach } from '@jest/globals';

import { MemoryLogSink, sink } from '@/utils/log';

/**
 * Collect what the code under test logs instead of printing it. Call it once at
 * the top of a test file or `describe`; the returned sink is emptied for each
 * test and shows every line written during it.
 */
export function captureLogs(): MemoryLogSink {
  const memory = new MemoryLogSink();
  let restore: (() => void) | null = null;
  beforeEach(() => {
    memory.lines.length = 0;
    restore = sink.use(memory);
  });
  afterEach(() => {
    restore?.();
    restore = null;
  });
  return memory;
}
