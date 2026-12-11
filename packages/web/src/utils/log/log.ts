/**
 * @packageDocumentation
 *
 * Structured logging for Workers Logs. Each log call emits a single
 * JSON line (no multi-line stack traces) so the Cloudflare dashboard
 * indexes fields directly. Using these wrappers consistently means we
 * can query e.g. `event = "torrent.lookup" status:error` later.
 */

import { errorContext } from '@/utils/tracing';
import { sink } from './sink';

/** The levels a structured log line can have. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/**
 * Required + extra fields for a structured log entry. `event` and
 * `level` are always set; any other fields you pass land verbatim.
 * @public
 */
export type LogFields = {
  /** Stable event identifier (e.g. `"torrent.lookup"`). */
  readonly event: string;
} & Record<string, unknown>;

/**
 * The text of a thrown value, for a log field: an `Error`'s message, else the value as a string.
 *
 * @param error - a thrown value
 * @returns the error's message, or the value as text
 * @public
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Write one structured line to the log sink.
 *
 * @param level - the level of the line
 * @param fields - the fields of the line
 */
function emit(level: LogLevel, fields: LogFields): void {
  const line = JSON.stringify({
    level,
    ...fields,
    ts: new Date().toISOString(),
  });
  if (level === 'error' || level === 'warn') {
    sink.error(line);
  } else {
    sink.log(line);
  }
}

/**
 * Emit an info-level structured log.
 *
 * @param fields - what to log, with the event name
 * @public
 */
export function logInfo(fields: LogFields): void {
  emit('info', fields);
}

/**
 * Emit a warn-level structured log.
 *
 * @param fields - what to log, with the event name
 * @public
 */
export function logWarn(fields: LogFields): void {
  emit('warn', fields);
}

/**
 * Emit an error-level structured log.
 *
 * @param fields - what to log, with the event name
 * @public
 */
export function logError(fields: LogFields): void {
  emit('error', fields);
  // Issues groups errors by this name. Only the event name is sent: the
  // fields can carry text from requests and providers.
  void errorContext.recordException('LoggedError', fields.event);
}
