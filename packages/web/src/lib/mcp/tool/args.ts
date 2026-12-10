/**
 * @packageDocumentation
 *
 * Reading the `arguments` of an MCP tool call. They arrive as untrusted JSON
 * from an assistant, which may send a number as a string, one value where a
 * list was expected, or nothing at all, so every reader here takes `unknown`
 * and answers with a plain, safe value instead of throwing.
 */

/** The most results a tool returns unless asked for fewer. */
const DEFAULT_LIMIT = 12;

/** The most results a tool will ever return, whatever is asked. */
const MAX_LIMIT = 50;

import type { ArgumentSpellings } from './tool';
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

/**
 * Reads the arguments an MCP tool is called with.
 *
 * @public
 */
export class ToolArguments implements ToolArgumentReader {
  /**
   * A string argument, trimmed; empty when absent or not a string.
   *
   * @param value - what the model sent
   * @returns the trimmed text, or an empty string
   */
  public stringArg(value?: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  /**
   * An argument given as one string or a list of them, as a list. Numbers count
   * as strings, commas split ("a, b" is two values), and blanks are dropped.
   *
   * @param value - one string or a list
   * @returns the values, one per entry
   */
  public stringListArg(value?: unknown): readonly string[] {
    const list = Array.isArray(value)
      ? value
      : [value].filter((item) => item !== undefined);
    return list
      .filter((v) => typeof v === 'string' || typeof v === 'number')
      .flatMap((v) => String(v).split(','))
      .map((v) => v.trim())
      .filter(Boolean);
  }

  /**
   * A number argument, also accepting a numeric string; undefined otherwise.
   *
   * @param value - what the model sent
   * @returns the number, or `undefined`
   */
  public numberArg(value: unknown): number | undefined {
    const n =
      typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
  }

  /**
   * The result limit asked for, whole and kept within 1 to 50 (12 when not given).
   *
   * @param value - what the model sent
   * @returns a result count between 1 and the maximum
   */
  public limitArg(value?: unknown): number {
    const n = this.numberArg(value);
    return Math.min(
      Math.max(n === undefined ? DEFAULT_LIMIT : Math.floor(n), 1),
      MAX_LIMIT,
    );
  }

  /**
   * The position to start a page of results from: a whole number, never negative (0 when not given).
   *
   * @param value - what the model sent
   * @returns how many results to skip, never negative
   */
  public offsetArg(value?: unknown): number {
    const n = this.numberArg(value);
    return n === undefined ? 0 : Math.max(Math.floor(n), 0);
  }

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
  public canonicalArguments(
    args: Readonly<Record<string, unknown>>,
    spellings: ArgumentSpellings = {},
  ): Readonly<Record<string, unknown>> {
    const aliases = Object.entries(spellings.aliases ?? {});
    const renamed = Object.fromEntries(
      Object.entries(args).map(([key, value]) => {
        const alias = aliases.find(([from]) => from === key);
        return alias && !Object.hasOwn(args, alias[1])
          ? [alias[1], value]
          : [key, value];
      }),
    );
    const lists = spellings.listsOfText ?? [];
    return Object.fromEntries(
      Object.entries(renamed).map(([key, value]) => [
        key,
        lists.includes(key) && typeof value === 'string' ? [value] : value,
      ]),
    );
  }

  /**
   * An argument read as text the way the tools always have: a missing value
   * becomes empty, and anything that is not a string is spelled out with
   * `String()` (so `5` is "5"). Unlike {@link stringArg} it does not trim.
   *
   * @param value - what the model sent
   * @returns the text, or an empty string
   */
  public textArg(value: unknown): string {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      typeof value === 'bigint'
    ) {
      return String(value);
    }
    return '';
  }
}

/**
 * The shared ToolArguments.
 *
 * @public
 */
export const toolArgs = new ToolArguments();
