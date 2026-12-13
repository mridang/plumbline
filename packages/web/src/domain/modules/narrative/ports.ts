/**
 * @packageDocumentation
 *
 * What the narrative module needs from outside it: the catalogue of checks,
 * whose names, descriptions and references an issue quotes, and the cleaning
 * and counting of text. The composition root satisfies each port with an
 * object built from another module's service, so this module imports no other
 * module.
 */

/** One check of the catalogue, as far as the words of an issue go. */
export interface IssueCheck {
  readonly name: string;
  readonly description: string;
  /** Where the rule comes from, when the check links it. */
  readonly reference?: string;
  /** Who usually makes the fix (the web server, the DNS zone, ...). */
  readonly fixer?: string;
}

/** The checks an issue can be about. */
export interface CheckLookup {
  /**
   * The check with this id.
   *
   * @param id - the check's id
   * @returns the check, or undefined for an id that is not a check
   */
  lookup(id: string): IssueCheck | undefined;
  /**
   * Whether `id` names a check of the catalogue.
   *
   * @param id - the id
   * @returns whether it is a check
   */
  has(id: string): boolean;
}

/** The cleaning and counting of text that the issue texts are made of. */
export interface TextRules {
  /**
   * Text from a person's configuration file, made safe to show on GitHub.
   *
   * @param text - the text as written
   * @returns the text, safe to show
   */
  safeText(text: string): string;
  /**
   * Cuts text to what GitHub accepts in one field.
   *
   * @param text - the text to cut
   * @returns the text, no longer than the limit
   */
  withinLimit(text: string): string;
  /**
   * A number with the word for it, in the singular or the plural.
   *
   * @param n - the number
   * @param word - the word for one of them
   * @returns the number and the word
   */
  amount(n: number, word: string): string;
  /**
   * The sentence that says which rules file the checks came from, and which
   * problems it holds.
   *
   * @param source - the file the rules came from, or null
   * @param problems - what is wrong with that file
   * @returns the sentence
   */
  rulesNote(source: string | null, problems: readonly string[]): string;
}
