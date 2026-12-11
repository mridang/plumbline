import type { LoggedLine, LogSink, SinkLevel } from './types';

/**
 * Keeps what it is given, for a test to read.
 *
 * @public
 */
export class MemoryLogSink implements LogSink {
  /** Every line written, in order. */
  public readonly lines: LoggedLine[] = [];

  /**
   * Keep the line.
   *
   * @param level - the level to write at
   * @param args - what to write
   */
  public write(level: SinkLevel, args: readonly unknown[]): void {
    // eslint-disable-next-line functional/immutable-data -- the sink exists to keep the lines written, in order
    this.lines.push({ level, args });
  }

  /**
   * The arguments of each line written at `level`, in order.
   *
   * @param level - the level to read
   * @returns the arguments of each line, in order
   */
  public args(level: SinkLevel): readonly (readonly unknown[])[] {
    return this.at(level).map((line) => line.args);
  }

  /**
   * The lines written at `level`.
   *
   * @param level - the level to read
   * @returns the lines written at the level
   */
  public at(level: SinkLevel): readonly LoggedLine[] {
    return this.lines.filter((line) => line.level === level);
  }
}
