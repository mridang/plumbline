import { LOCALE } from './locale';

/** How many precisions, 0 to 6 places, have a formatter built once. */
const COMMON_PRECISIONS = 7;

/**
 * Writes counts, quantities, sizes, percentages and ratings in English, and
 * chooses the plural form of a noun.
 */
export class NumberWriter {
  /** Chooses the plural form of a noun. */
  private readonly plurals = new Intl.PluralRules(LOCALE);
  /** Writes whole numbers with thousands separators. */
  private readonly counts = new Intl.NumberFormat(LOCALE);
  /** Writes plain decimals at each common precision, with no thousands separators. */
  private readonly decimals = Array.from(
    { length: COMMON_PRECISIONS },
    (_, places) => decimalFormat(places),
  );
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
  /** Writes a large number in short form. */
  private readonly shortened = new Intl.NumberFormat(LOCALE, {
    notation: 'compact',
    maximumFractionDigits: 1,
  });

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
      this.decimals[maxFractionDigits] ?? decimalFormat(maxFractionDigits);
    return format.format(value);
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
}

/**
 * A formatter that keeps at most `maxFractionDigits` decimal places.
 *
 * @param maxFractionDigits - the most decimal places to keep
 * @returns a formatter for that many places
 */
function decimalFormat(maxFractionDigits: number): Intl.NumberFormat {
  return new Intl.NumberFormat(LOCALE, {
    maximumFractionDigits: maxFractionDigits,
    useGrouping: false,
  });
}
