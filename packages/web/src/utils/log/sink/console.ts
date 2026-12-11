import type { LogSink, SinkLevel } from './types';

/**
 * Writes to the platform console, looked up at call time.
 *
 * @public
 */
export class ConsoleLogSink implements LogSink {
  /**
   * Write to the console method of the same name.
   *
   * @param level - the level to write at
   * @param args - what to write
   */
  public write(level: SinkLevel, args: readonly unknown[]): void {
    console[level](...args);
  }
}
