import type { ArgumentSpellings } from './spellings';

/**
 * The operations of {@link ToolArguments}.
 *
 * @public
 */
export interface ToolArgumentReader {
  /**
   * A string argument, trimmed; empty when absent or not a string.
   *
   * @param value - what the model sent
   * @returns the trimmed text, or an empty string
   */
  stringArg(value?: unknown): string;
  /**
   * An argument given as one string or a list of them, as a list. Numbers count
   * as strings, commas split ("a, b" is two values), and blanks are dropped.
   *
   * @param value - one string or a list
   * @returns the values, one per entry
   */
  stringListArg(value?: unknown): readonly string[];
  /**
   * A number argument, also accepting a numeric string; undefined otherwise.
   *
   * @param value - what the model sent
   * @returns the number, or `undefined`
   */
  numberArg(value: unknown): number | undefined;
  /**
   * The result limit asked for, whole and kept within 1 to 50 (12 when not given).
   *
   * @param value - what the model sent
   * @returns a result count between 1 and the maximum
   */
  limitArg(value?: unknown): number;
  /**
   * The position to start a page of results from: a whole number, never negative (0 when not given).
   *
   * @param value - what the model sent
   * @returns how many results to skip, never negative
   */
  offsetArg(value?: unknown): number;
  /**
   * The arguments of a call, with the harmless slips the tool forgives put right.
   * Nothing else is guessed: a number sent as text, a wrong type or an unknown
   * name is still left for the schema check to refuse, so the assistant is told
   * and can say it right. When both an alias and its canonical name are present
   * the arguments are left as they are, and the check refuses the alias.
   *
   * The spellings come from the tool rather than from a table keyed by tool name,
   * so this library needs to know nothing about any app's tools.
   *
   * @param args - what the model sent
   * @param spellings - the looser spellings the tool forgives
   * @returns the arguments under their canonical names
   */
  canonicalArguments(
    args: Readonly<Record<string, unknown>>,
    spellings?: ArgumentSpellings,
  ): Readonly<Record<string, unknown>>;
  /**
   * An argument read as text the way the tools always have: a missing value
   * becomes empty, and anything that is not a string is spelled out with
   * `String()` (so `5` is "5"). Unlike {@link stringArg} it does not trim.
   *
   * @param value - what the model sent
   * @returns the text, or an empty string
   */
  textArg(value: unknown): string;
}
