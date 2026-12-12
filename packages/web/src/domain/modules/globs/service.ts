/**
 * @packageDocumentation
 *
 * The small patterns `plumbline.yaml` uses for environment names: `*` stands
 * for any run of characters (none included) and `?` for exactly one, and the
 * match ignores case. Everything else, including `.` and `[`, is itself. It is
 * a hand-written matcher, not a regular expression, so a pattern from a
 * repository's file can never be slow or invalid.
 */

/** Matches names against the patterns of `plumbline.yaml`. */
export class GlobMatcher {
  /**
   * Whether `text` is matched by `pattern` as a whole. The match walks the
   * pattern once, keeping for each length of the text whether the pattern so
   * far can have consumed exactly that much of it, so the work grows with the
   * product of the two lengths and never with recursion.
   *
   * @param pattern - the pattern, with `*` and `?`
   * @param text - the name to test
   * @returns whether the whole name matches
   */
  public matches(pattern: string, text: string): boolean {
    const lowered = text.toLowerCase();
    const have = Array.from({ length: lowered.length }, (_, at) =>
      lowered.charAt(at),
    );
    const initial = Array.from(
      { length: have.length + 1 },
      (_, length) => length === 0,
    );
    const lowerPattern = pattern.toLowerCase();
    const reached = Array.from({ length: lowerPattern.length }, (_, at) =>
      lowerPattern.charAt(at),
    ).reduce((before, symbol) => {
      if (symbol === '*') {
        const first = before.indexOf(true);
        return before.map((_, length) => first !== -1 && first <= length);
      }
      return before.map(
        (_, length) =>
          length > 0 &&
          before[length - 1] === true &&
          (symbol === '?' || symbol === have[length - 1]),
      );
    }, initial);
    return reached[have.length] === true;
  }

  /**
   * Whether `text` is matched by any of `patterns`.
   *
   * @param patterns - the patterns
   * @param text - the name to test
   * @returns whether at least one matches
   */
  public matchesAny(patterns: readonly string[], text: string): boolean {
    return patterns.some((pattern) => this.matches(pattern, text));
  }
}
