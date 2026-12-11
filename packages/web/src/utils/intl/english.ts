import { NumberWriter } from './numbers';
import { TextWriter } from './text';
import { TimeWriter } from './time';
import type { Moment, TextFormatter } from './types';

/**
 * Writes numbers, dates, lists and words in English, the one locale of the interface.
 *
 * It keeps no formatting rules of its own. Each call goes to the writer for
 * that kind of text: {@link NumberWriter} for numbers and sizes,
 * {@link TimeWriter} for dates and times, and {@link TextWriter} for ordering,
 * lists, language names and truncation.
 *
 * @public
 */
export class EnglishTextFormatter implements TextFormatter {
  /** Writes numbers, sizes, percentages, ratings and plural nouns. */
  private readonly numbers = new NumberWriter();
  /** Writes dates, times, gaps in time and durations. */
  private readonly time = new TimeWriter();
  /** Orders, folds, joins and cuts text, and names languages. */
  private readonly text = new TextWriter();

  /**
   * Compare two strings the way a person would alphabetise them: accents and
   * case are ignored, and runs of digits compare as numbers. Bound, so it can be
   * handed straight to `sort`.
   */
  public readonly compareText = (a: string, b: string): number =>
    this.text.compareText(a, b);

  /**
   * Fold text for searching: lower case with accents removed.
   *
   * @param text - the text to fold
   * @returns the folded text
   */
  public foldText(text: string): string {
    return this.text.foldText(text);
  }

  /**
   * A count with its noun in the right plural form.
   *
   * @param n - how many
   * @param one - the singular noun
   * @param many - the plural noun, when it is not the singular with an "s"
   * @returns the count and the noun, such as "2 items"
   */
  public countOf(n: number, one: string, many?: string): string {
    return this.numbers.countOf(n, one, many);
  }

  /**
   * A plain decimal for a quantity: at most `maxFractionDigits` places, no
   * trailing zeros and no thousands separators.
   *
   * @param value - the quantity
   * @param maxFractionDigits - the most decimal places to keep
   * @returns the number as text
   */
  public formatQuantityNumber(
    value: number,
    maxFractionDigits?: number,
  ): string {
    return this.numbers.formatQuantityNumber(value, maxFractionDigits);
  }

  /**
   * How long ago (or from now) a moment is, in words.
   *
   * @param when - the moment
   * @param now - what to measure from
   * @returns the gap in words, such as "3 days ago"
   */
  public relativeTime(when: Date | string, now?: Date): string {
    return this.time.relativeTime(when, now);
  }

  /**
   * "a, b and c".
   *
   * @param items - what to join
   * @returns the items joined with "and"
   */
  public listAnd(items: readonly string[]): string {
    return this.text.listAnd(items);
  }

  /**
   * "a, b or c".
   *
   * @param items - what to join
   * @returns the items joined with "or"
   */
  public listOr(items: readonly string[]): string {
    return this.text.listOr(items);
  }

  /**
   * A rating or score with exactly one decimal place.
   *
   * @param value - the rating
   * @returns the rating with one decimal place
   */
  public formatRating(value: number): string {
    return this.numbers.formatRating(value);
  }

  /**
   * A size in gigabytes, to one decimal place at most.
   *
   * @param gigabyteCount - the size in gigabytes
   * @returns the size in gigabytes
   */
  public formatGigabytes(gigabyteCount: number): string {
    return this.numbers.formatGigabytes(gigabyteCount);
  }

  /**
   * A file size in bytes, in gigabytes from 1 GB up and megabytes below.
   *
   * @param bytes - the size in bytes
   * @returns the size in gigabytes or megabytes
   */
  public formatSize(bytes: number): string {
    return this.numbers.formatSize(bytes);
  }

  /**
   * A fraction as a whole-number percentage.
   *
   * @param fraction - the fraction, where 1 is the whole
   * @returns the percentage
   */
  public formatPercent(fraction: number): string {
    return this.numbers.formatPercent(fraction);
  }

  /**
   * An hour of the day (0 to 23) as a 24-hour clock time.
   *
   * @param hour - the hour of the day, 0 to 23
   * @returns the clock time
   */
  public formatHour(hour: number): string {
    return this.time.formatHour(hour);
  }

  /**
   * A day written out in full, in UTC.
   *
   * @param when - an ISO date, an ISO timestamp, milliseconds or a `Date`
   * @returns the day written out
   */
  public formatDay(when: Moment): string {
    return this.time.formatDay(when);
  }

  /**
   * A moment as a short date and time in UTC.
   *
   * @param when - an ISO timestamp, milliseconds or a `Date`
   * @returns the date and time
   */
  public formatTimestamp(when: Moment): string {
    return this.time.formatTimestamp(when);
  }

  /**
   * A count of things, grouped in thousands.
   *
   * @param value - the count
   * @returns the count with thousands separators
   */
  public formatCount(value: number): string {
    return this.numbers.formatCount(value);
  }

  /**
   * A count in short form for tight places.
   *
   * @param value - the count
   * @returns the count in short form
   */
  public formatCompact(value: number): string {
    return this.numbers.formatCompact(value);
  }

  /**
   * A length of time in prose, from its parts.
   *
   * @param parts - the parts of the duration
   * @returns the duration in prose
   */
  public formatDuration(
    parts: Partial<Record<Intl.DurationFormatUnit, number>>,
  ): string {
    return this.time.formatDuration(parts);
  }

  /**
   * How long something took, from milliseconds.
   *
   * @param milliseconds - how long it took, in milliseconds
   * @returns the elapsed time
   */
  public formatElapsed(milliseconds: number): string {
    return this.time.formatElapsed(milliseconds);
  }

  /**
   * The name of a language from its code, or the code when it is not one.
   *
   * @param code - a language code
   * @returns the language's name, or the code when it is not one
   */
  public languageName(code: string): string {
    return this.text.languageName(code);
  }

  /**
   * How many characters a person sees in `text`.
   *
   * @param text - the text to count
   * @returns how many characters a person sees
   */
  public characterCount(text: string): number {
    return this.text.characterCount(text);
  }

  /**
   * Cut `text` to at most `limit` visible characters, ending on a whole word.
   *
   * @param text - the text to cut
   * @param limit - the most visible characters to keep
   * @returns the text, cut on a word boundary with an ellipsis when it was long
   */
  public truncate(text: string, limit: number): string {
    return this.text.truncate(text, limit);
  }
}

/**
 * The formatter the app uses: English, shared.
 *
 * @public
 */
export const intl: TextFormatter = new EnglishTextFormatter();
