/**
 * @packageDocumentation
 *
 * Where log lines go. Code writes to {@link sink}, which forwards to the
 * console in production; a test points it at a {@link MemoryLogSink} to read what
 * was logged, without replacing anything on the console itself.
 */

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

/**
 * The sink the app writes to, which can be pointed somewhere else and put back.
 *
 * @public
 */
export class SwitchableLogSink implements LogSink {
  /** The sink lines go to now. */
  private current: LogSink = new ConsoleLogSink();

  /**
   * Write to whichever sink is current.
   *
   * @param level - the level to write at
   * @param args - what to write
   */
  public write(level: SinkLevel, args: readonly unknown[]): void {
    this.current.write(level, args);
  }

  /**
   * Console-shaped writers, so code reads like it always did.
   *
   * @param args - what to write, as for the console method of the same name
   */
  public debug(...args: unknown[]): void {
    this.write('debug', args);
  }

  /**
   * Write at `info`.
   *
   * @param args - what to write, as for the console method of the same name
   */
  public info(...args: unknown[]): void {
    this.write('info', args);
  }

  /**
   * Write at `log`.
   *
   * @param args - what to write, as for the console method of the same name
   */
  public log(...args: unknown[]): void {
    this.write('log', args);
  }

  /**
   * Write at `warn`.
   *
   * @param args - what to write, as for the console method of the same name
   */
  public warn(...args: unknown[]): void {
    this.write('warn', args);
  }

  /**
   * Write at `error`.
   *
   * @param args - what to write, as for the console method of the same name
   */
  public error(...args: unknown[]): void {
    this.write('error', args);
  }

  /**
   * Point the app at `target`; the returned function puts the previous sink back.
   *
   * @param target - the sink to point the app at
   * @returns a function that puts the previous sink back
   */
  public use(target: LogSink): () => void {
    const previous = this.current;
    this.current = target;
    return () => {
      this.current = previous;
    };
  }
}

/**
 * The sink the app writes to.
 *
 * @public
 */
export const sink = new SwitchableLogSink();
