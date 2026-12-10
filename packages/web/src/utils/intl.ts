/**
 * @packageDocumentation
 *
 * Locale-aware text helpers built on the standard `Intl` APIs, so ordering,
 * counts, dates and lists are right for real-world text ("Éclair" sorts with E,
 * "1 item" vs "2 items", "3 days ago") instead of relying on code-unit
 * comparisons and hand-rolled plural checks.
 *
 * Everything here uses one fixed locale, English. The interface text around
 * these values is English, so mixing in the visitor's locale would produce
 * half-translated sentences, and a fixed locale keeps server and browser output
 * identical (no hydration mismatches, stable API messages). Changing
 * {@link LOCALE} is the single switch if the app is ever translated.
 */

/** The locale used for all formatting. */
const LOCALE = 'en';

/**
 * The locale for dates and times: English with the day before the month ("1
 * November 2026"), the order the interface already uses. It is separate from
 * {@link LOCALE} only for that reason.
 */
const DATE_LOCALE = 'en-GB';

/** Seconds in each unit, largest first, for choosing how to say an age. */
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** How many precisions, 0 to 6 places, have a formatter built once. */
const COMMON_PRECISIONS = 7;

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

/**
 * Writes numbers, dates, lists and words in English, the one locale of the interface.
 *
 * @public
 */
export class EnglishTextFormatter implements TextFormatter {
  /** Orders text the way a person would alphabetise it. */
  private readonly collator = new Intl.Collator(LOCALE, {
    // "Apple" = "apple" = "Äpple" for ordering purposes; ties fall to the caller.
    sensitivity: 'base',
    // "Item 2" before "Item 10".
    numeric: true,
  });
  /** Chooses the plural form of a noun. */
  private readonly plurals = new Intl.PluralRules(LOCALE);
  /** Writes whole numbers with thousands separators. */
  private readonly counts = new Intl.NumberFormat(LOCALE);
  /** Writes plain decimals at each common precision, with no thousands separators. */
  private readonly decimals = Array.from(
    { length: COMMON_PRECISIONS },
    (_, places) => this.decimalFormat(places),
  );
  /** Says a gap in time in words. */
  private readonly relative = new Intl.RelativeTimeFormat(LOCALE, {
    numeric: 'auto',
  });
  /** Joins items with "and". */
  private readonly andList = new Intl.ListFormat(LOCALE, {
    style: 'long',
    type: 'conjunction',
  });
  /** Joins items with "or". */
  private readonly orList = new Intl.ListFormat(LOCALE, {
    style: 'long',
    type: 'disjunction',
  });
  /** Writes a rating with exactly one decimal place. */
  private readonly ratings = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  /** Writes a size in gigabytes. */
  private readonly gigabytes = new Intl.NumberFormat(LOCALE, {
    style: 'unit',
    unit: 'gigabyte',
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  });
  /** Writes a size in whole megabytes. */
  private readonly megabytes = new Intl.NumberFormat(LOCALE, {
    style: 'unit',
    unit: 'megabyte',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  });
  /** Writes a fraction as a whole-number percentage. */
  private readonly percents = new Intl.NumberFormat(LOCALE, {
    style: 'percent',
    maximumFractionDigits: 0,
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
  /** Writes a large number in short form. */
  private readonly shortened = new Intl.NumberFormat(LOCALE, {
    notation: 'compact',
    maximumFractionDigits: 1,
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
  /** Names languages from their codes. */
  private readonly languages = new Intl.DisplayNames(LOCALE, {
    type: 'language',
  });
  /** Splits text into words. */
  private readonly words = new Intl.Segmenter(LOCALE, { granularity: 'word' });
  /** Splits text into the characters a person sees. */
  private readonly graphemes = new Intl.Segmenter(LOCALE, {
    granularity: 'grapheme',
  });

  /**
   * Compare two strings the way a person would alphabetise them: accents and
   * case are ignored, and runs of digits compare as numbers. Returns 0 for
   * strings that differ only by accent or case, so callers should break ties
   * themselves. Bound, so it can be handed straight to `sort`.
   */
  public readonly compareText = (a: string, b: string): number =>
    this.collator.compare(a, b);

  /**
   * Fold text for searching: lower case with accents removed, so "creme" finds
   * "Crème brûlée". (`Intl` can compare whole strings but has no substring
   * search, so matching uses this folded form with `includes`.)
   *
   * @param text - the text to fold
   * @returns the folded text
   */
  public foldText(text: string): string {
    return text
      .normalize('NFD')
      .replaceAll(/\p{M}+/gu, '')
      .toLowerCase();
  }

  /**
   * A count with its noun in the right plural form: `countOf(1, 'item')` is
   * "1 item", `countOf(2, 'item')` is "2 items". Pass `many` for nouns that
   * don't just add an "s".
   *
   * @param n - how many
   * @param one - the singular noun
   * @param many - the plural noun, when it is not the singular with an "s"
   * @returns the count and the noun, such as "2 items"
   */
  public countOf(n: number, one: string, many = `${one}s`): string {
    return `${this.counts.format(n)} ${this.plurals.select(n) === 'one' ? one : many}`;
  }

  /**
   * A plain decimal for a quantity: at most `maxFractionDigits` places, no
   * trailing zeros and no thousands separators ("0.5", "250", "1.25").
   *
   * @param value - the quantity
   * @param maxFractionDigits - the most decimal places to keep
   * @returns the number as text
   */
  public formatQuantityNumber(value: number, maxFractionDigits = 2): string {
    const format =
      this.decimals[maxFractionDigits] ?? this.decimalFormat(maxFractionDigits);
    return format.format(value);
  }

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
   * "a, b and c".
   *
   * @param items - what to join
   * @returns the items joined with "and"
   */
  public listAnd(items: readonly string[]): string {
    return this.andList.format(items);
  }

  /**
   * "a, b or c".
   *
   * @param items - what to join
   * @returns the items joined with "or"
   */
  public listOr(items: readonly string[]): string {
    return this.orList.format(items);
  }

  /**
   * A rating or score with exactly one decimal place: "8.0".
   *
   * @param value - the rating
   * @returns the rating with one decimal place
   */
  public formatRating(value: number): string {
    return this.ratings.format(value);
  }

  /**
   * A size in gigabytes, to one decimal place at most: "1.5 GB".
   *
   * @param gigabyteCount - the size in gigabytes
   * @returns the size in gigabytes
   */
  public formatGigabytes(gigabyteCount: number): string {
    return this.gigabytes.format(gigabyteCount);
  }

  /**
   * A file size in bytes, in gigabytes from 1 GB up and megabytes below: "640 MB".
   *
   * @param bytes - the size in bytes
   * @returns the size in gigabytes or megabytes
   */
  public formatSize(bytes: number): string {
    return bytes >= 1_000_000_000
      ? this.gigabytes.format(bytes / 1_000_000_000)
      : this.megabytes.format(bytes / 1_000_000);
  }

  /**
   * A fraction as a whole-number percentage: `formatPercent(0.256)` is "26%".
   *
   * @param fraction - the fraction, where 1 is the whole
   * @returns the percentage
   */
  public formatPercent(fraction: number): string {
    return this.percents.format(fraction);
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
   * A count of things, grouped in thousands: `formatCount(1234)` is "1,234".
   *
   * @param value - the count
   * @returns the count with thousands separators
   */
  public formatCount(value: number): string {
    return this.counts.format(value);
  }

  /**
   * A count in short form for tight places: `formatCompact(1234)` is "1.2K".
   *
   * @param value - the count
   * @returns the count in short form
   */
  public formatCompact(value: number): string {
    return this.shortened.format(value);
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

  /**
   * The name of a language from its code: `languageName('ja')` is "Japanese". A
   * code that is not a language tag (such as "?") comes back unchanged.
   *
   * @param code - a language code
   * @returns the language's name, or the code when it is not one
   */
  public languageName(code: string): string {
    try {
      return this.languages.of(code) ?? code;
    } catch {
      return code;
    }
  }

  /**
   * How many characters a person sees in `text`: "👨‍👩‍👧" is one, where `length` says eight.
   *
   * @param text - the text to count
   * @returns how many characters a person sees
   */
  public characterCount(text: string): number {
    return [...this.graphemes.segment(text)].length;
  }

  /**
   * Cut `text` to at most `limit` visible characters, ending on a whole word,
   * and add an ellipsis if anything was left off. Counts what a person sees, so
   * an emoji or an accented letter is never cut in half.
   *
   * @param text - the text to cut
   * @param limit - the most visible characters to keep
   * @returns the text, cut on a word boundary with an ellipsis when it was long
   */
  public truncate(text: string, limit: number): string {
    if (this.characterCount(text) <= limit) {
      return text;
    }
    const segments = Array.from(
      this.words.segment(text),
      ({ segment }) => segment,
    );
    const fit = (index: number, used: number): number => {
      const next = used + this.characterCount(segments[index] ?? '');
      return index < segments.length && next <= limit
        ? fit(index + 1, next)
        : index;
    };
    return `${segments.slice(0, fit(0, 0)).join('').trimEnd()}…`;
  }

  /**
   * A formatter that keeps at most `maxFractionDigits` decimal places.
   *
   * @param maxFractionDigits - the most decimal places to keep
   * @returns a formatter for that many places
   */
  private decimalFormat(maxFractionDigits: number): Intl.NumberFormat {
    return new Intl.NumberFormat(LOCALE, {
      maximumFractionDigits: maxFractionDigits,
      useGrouping: false,
    });
  }
}

/**
 * The formatter the app uses: English, shared.
 *
 * @public
 */
export const intl: TextFormatter = new EnglishTextFormatter();
