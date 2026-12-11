import { DATE_LOCALE, LOCALE } from './locale';
import type { Moment } from './types';

/** Seconds in each unit, largest first, for choosing how to say an age. */
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/**
 * Writes dates, times, gaps in time and durations in English.
 */
export class TimeWriter {
  /** Says a gap in time in words. */
  private readonly relative = new Intl.RelativeTimeFormat(LOCALE, {
    numeric: 'auto',
  });
  /** Writes an hour of the day as a 24-hour clock time. */
  private readonly hours = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  });
  /** Writes a day in full, in UTC. */
  private readonly day = new Intl.DateTimeFormat(DATE_LOCALE, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  /** Writes a moment as a short date and time, in UTC. */
  private readonly timestamp = new Intl.DateTimeFormat(DATE_LOCALE, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  /** Writes seconds with one decimal place. */
  private readonly secondsFormat = new Intl.NumberFormat(LOCALE, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow',
    maximumFractionDigits: 1,
  });
  /** Writes a length of time in prose. */
  private readonly durations = new Intl.DurationFormat(LOCALE, {
    style: 'narrow',
  });

  /**
   * How long ago (or from now) a moment is, in words: "yesterday", "3 days
   * ago", "in 2 hours". Anything within a minute is "now".
   *
   * @param when - the moment
   * @param now - what to measure from
   * @returns the gap in words, such as "3 days ago"
   */
  public relativeTime(when: Date | string, now: Date = new Date()): string {
    const seconds = (new Date(when).getTime() - now.getTime()) / 1000;
    const magnitude = Math.abs(seconds);
    const found = UNITS.find(([, size]) => magnitude >= size);
    return found
      ? this.relative.format(Math.round(seconds / found[1]), found[0])
      : this.relative.format(0, 'second');
  }

  /**
   * An hour of the day (0 to 23) as a 24-hour clock time: `formatHour(7)` is "07:00".
   *
   * @param hour - the hour of the day, 0 to 23
   * @returns the clock time
   */
  public formatHour(hour: number): string {
    return this.hours.format(Date.UTC(1970, 0, 1, hour));
  }

  /**
   * A day written out in full, in UTC so it reads the same in every time zone:
   * `formatDay('2026-11-01')` is "1 November 2026". Takes an ISO date, an ISO
   * timestamp, a number of milliseconds or a `Date`.
   *
   * @param when - an ISO date, an ISO timestamp, milliseconds or a `Date`
   * @returns the day written out
   */
  public formatDay(when: Moment): string {
    const date =
      typeof when === 'string' && when.length === 10
        ? `${when}T00:00:00Z`
        : when;
    return this.day.format(new Date(date));
  }

  /**
   * A moment as a short date and time in UTC: "1 Nov 2026, 10:00".
   *
   * @param when - an ISO timestamp, milliseconds or a `Date`
   * @returns the date and time
   */
  public formatTimestamp(when: Moment): string {
    return this.timestamp.format(new Date(when));
  }

  /**
   * A length of time in prose, from its parts: `formatDuration({ hours: 1, minutes: 30 })` is "1h 30m".
   *
   * @param parts - the parts of the duration
   * @returns the duration in prose
   */
  public formatDuration(
    parts: Partial<Record<Intl.DurationFormatUnit, number>>,
  ): string {
    return this.durations.format(parts);
  }

  /**
   * How long something took, from milliseconds: "21.1s" under a minute, and
   * "1m 5s" from a minute up. Never negative.
   *
   * @param milliseconds - how long it took, in milliseconds
   * @returns the elapsed time
   */
  public formatElapsed(milliseconds: number): string {
    const seconds = Math.max(0, milliseconds) / 1000;
    if (seconds < 59.95) {
      return this.secondsFormat.format(seconds);
    }
    const whole = Math.round(seconds);
    return this.durations.format({
      minutes: Math.floor(whole / 60),
      seconds: whole % 60,
    });
  }
}
