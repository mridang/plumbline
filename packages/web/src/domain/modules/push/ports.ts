/**
 * @packageDocumentation
 *
 * What push needs from outside its module: a check of which fields of a
 * request body the API does not know. `src/domain/services.ts` supplies it
 * from the domains module, which owns the API's field rules.
 */

/**
 * Tells which fields of a request body the API does not know, so push
 * refuses a body with a typo in a field name in the same words as the rest
 * of the API.
 */
export interface DomainNames {
  /**
   * What is wrong with the fields of `body` that `known` does not name.
   *
   * @param body - the request body
   * @param known - the field names the endpoint accepts
   * @returns one sentence for each unknown field
   */
  unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[];
}
