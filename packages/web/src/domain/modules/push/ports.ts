/**
 * @packageDocumentation
 *
 * What push needs from outside: the checking of the fields of a request body.
 */

/** Tells which fields of a request body are unknown. */
export interface DomainNames {
  /** What is wrong with the fields of `body` that `known` does not name, one sentence each. */
  unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[];
}
