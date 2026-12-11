/**
 * The levels a line can be written at.
 *
 * @public
 */
export type SinkLevel = 'debug' | 'info' | 'log' | 'warn' | 'error';

/**
 * Takes log lines.
 *
 * @public
 */
export interface LogSink {
  /**
   * Write one line (or a message and its details) at `level`.
   *
   * @param level - the level to write at
   * @param args - what to write
   */
  write(level: SinkLevel, args: readonly unknown[]): void;
}

/**
 * One line a {@link MemoryLogSink} kept.
 *
 * @public
 */
export interface LoggedLine {
  /** The level the line was written at. */
  readonly level: SinkLevel;
  /** What was written. */
  readonly args: readonly unknown[];
}
