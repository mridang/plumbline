import { ConsoleLogSink } from './console';
import type { LogSink, SinkLevel } from './types';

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
