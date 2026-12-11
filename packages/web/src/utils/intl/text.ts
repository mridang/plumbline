import { LOCALE } from './locale';

/**
 * Writes text in English: orders and folds it for search, joins lists, names
 * languages, counts visible characters and cuts text to a length.
 */
export class TextWriter {
  /** Orders text the way a person would alphabetise it. */
  private readonly collator = new Intl.Collator(LOCALE, {
    // "Apple" = "apple" = "Äpple" for ordering purposes; ties fall to the caller.
    sensitivity: 'base',
    // "Item 2" before "Item 10".
    numeric: true,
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
}
