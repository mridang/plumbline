/**
 * @packageDocumentation
 *
 * What the intake of a report needs from outside it: the checks a report may
 * name, and how the fields of a request body are checked. The composition root
 * satisfies them.
 */

/** The outcome of reading a body: a value, or what is wrong with it. */
export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

/** The checks a report may name. */
export interface CheckCatalogue {
  /**
   * Whether the id names a check.
   *
   * @param id - the id to test
   * @returns whether it is a check
   */
  has(id: string): boolean;
  /**
   * The check's display name.
   *
   * @param id - the check's id
   * @returns the name, or undefined for an id that is not a check
   */
  nameOf(id: string): string | undefined;
}

/** How a request body is checked for fields nobody asked for. */
export interface BodyFields {
  /**
   * A message for each field of the body that is not in `known`.
   *
   * @param body - the posted body
   * @param known - the fields that are allowed
   * @returns one message for each unknown field
   */
  unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[];
}
