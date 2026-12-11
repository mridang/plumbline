/**
 * @packageDocumentation
 *
 * Logging: the helpers that write an error or a warning as one structured line, and the sink they write to.
 *
 * The helpers (`logInfo`, `logWarn`, `logError`) each write one JSON line through
 * the shared {@link sink}. `errorMessage` turns any thrown value into text for a
 * log field. A test points the sink at a {@link MemoryLogSink} to read what was
 * written, and puts the previous sink back afterwards.
 *
 * ```ts
 * import { logWarn, MemoryLogSink, sink } from '@/utils/log';
 *
 * const lines = new MemoryLogSink();
 * const restore = sink.use(lines);
 * logWarn({ event: 'quota.low', remaining: 2 });
 * restore();
 * ```
 */

export { errorMessage, logError, logInfo, logWarn } from './log';
export { sink, MemoryLogSink } from './sink';
