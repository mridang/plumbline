/**
 * A point in time as callers hold it.
 *
 * @public
 */
export type Moment = Date | string | number;

/**
 * What the app needs to write numbers, dates, lists and words for a person.
 *
 * @public
 */
export interface TextFormatter {
  /**
   * Compare two strings the way a person would alphabetise them.
   *
   * @param a - the first text
   * @param b - the second text
   * @returns a negative number, zero or a positive number, as for `sort`
   */
  readonly compareText: (a: string, b: string) => number;
  /**
   * Fold text for searching: lower case with accents removed.
   *
   * @param text - the text to fold
   * @returns the folded text
   */
  foldText(text: string): string;
  /**
   * A count with its noun in the right plural form.
   *
   * @param n - how many
   * @param one - the singular noun
   * @param many - the plural noun, when it is not the singular with an "s"
   * @returns the count and the noun, such as "2 items"
   */
  countOf(n: number, one: string, many?: string): string;
  /**
   * A plain decimal for a quantity.
   *
   * @param value - the quantity
   * @param maxFractionDigits - the most decimal places to keep
   * @returns the number as text
   */
  formatQuantityNumber(value: number, maxFractionDigits?: number): string;
  /**
   * How long ago (or from now) a moment is, in words.
   *
   * @param when - the moment
   * @param now - what to measure from
   * @returns the gap in words, such as "3 days ago"
   */
  relativeTime(when: Date | string, now?: Date): string;
  /**
   * "a, b and c".
   *
   * @param items - what to join
   * @returns the items joined with "and"
   */
  listAnd(items: readonly string[]): string;
  /**
   * "a, b or c".
   *
   * @param items - what to join
   * @returns the items joined with "or"
   */
  listOr(items: readonly string[]): string;
  /**
   * A rating or score with exactly one decimal place.
   *
   * @param value - the rating
   * @returns the rating with one decimal place
   */
  formatRating(value: number): string;
  /**
   * A size in gigabytes, to one decimal place at most.
   *
   * @param gigabyteCount - the size in gigabytes
   * @returns the size in gigabytes
   */
  formatGigabytes(gigabyteCount: number): string;
  /**
   * A file size in bytes, in gigabytes from 1 GB up and megabytes below.
   *
   * @param bytes - the size in bytes
   * @returns the size in gigabytes or megabytes
   */
  formatSize(bytes: number): string;
  /**
   * A fraction as a whole-number percentage.
   *
   * @param fraction - the fraction, where 1 is the whole
   * @returns the percentage
   */
  formatPercent(fraction: number): string;
  /**
   * An hour of the day (0 to 23) as a 24-hour clock time.
   *
   * @param hour - the hour of the day, 0 to 23
   * @returns the clock time
   */
  formatHour(hour: number): string;
  /**
   * A day written out in full, in UTC.
   *
   * @param when - an ISO date, an ISO timestamp, milliseconds or a `Date`
   * @returns the day written out
   */
  formatDay(when: Moment): string;
  /**
   * A moment as a short date and time in UTC.
   *
   * @param when - an ISO timestamp, milliseconds or a `Date`
   * @returns the date and time
   */
  formatTimestamp(when: Moment): string;
  /**
   * A count of things, grouped in thousands.
   *
   * @param value - the count
   * @returns the count with thousands separators
   */
  formatCount(value: number): string;
  /**
   * A count in short form for tight places.
   *
   * @param value - the count
   * @returns the count in short form
   */
  formatCompact(value: number): string;
  /**
   * A length of time in prose, from its parts.
   *
   * @param parts - the parts of the duration
   * @returns the duration in prose
   */
  formatDuration(
    parts: Partial<Record<Intl.DurationFormatUnit, number>>,
  ): string;
  /**
   * How long something took, from milliseconds.
   *
   * @param milliseconds - how long it took, in milliseconds
   * @returns the elapsed time
   */
  formatElapsed(milliseconds: number): string;
  /**
   * The name of a language from its code.
   *
   * @param code - a language code
   * @returns the language's name, or the code when it is not one
   */
  languageName(code: string): string;
  /**
   * How many characters a person sees in `text`.
   *
   * @param text - the text to count
   * @returns how many characters a person sees
   */
  characterCount(text: string): number;
  /**
   * Cut `text` to at most `limit` visible characters, ending on a whole word.
   *
   * @param text - the text to cut
   * @param limit - the most visible characters to keep
   * @returns the text, cut on a word boundary with an ellipsis when it was long
   */
  truncate(text: string, limit: number): string;
}
