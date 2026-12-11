/**
 * @packageDocumentation
 *
 * Where log lines go. Code writes to {@link sink}, which forwards to the
 * console in production; a test points it at a {@link MemoryLogSink} to read what
 * was logged, without replacing anything on the console itself.
 *
 * The folder has four parts. `types` holds the levels and the {@link LogSink}
 * contract. `console` holds {@link ConsoleLogSink}, which writes to the platform
 * console. `memory` holds {@link MemoryLogSink}, which keeps lines for a test to
 * read. `switchable` holds {@link SwitchableLogSink} and the shared {@link sink}
 * the app writes to, which can be pointed at another sink and put back.
 *
 * ```ts
 * import { MemoryLogSink, sink } from '@/utils/log';
 *
 * const lines = new MemoryLogSink();
 * const restore = sink.use(lines);
 * sink.warn('cache miss');
 * restore();
 * lines.args('warn');
 * ```
 */
export type { LoggedLine, LogSink, SinkLevel } from './types';
export { ConsoleLogSink } from './console';
export { MemoryLogSink } from './memory';
export { SwitchableLogSink, sink } from './switchable';
