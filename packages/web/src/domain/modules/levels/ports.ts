/**
 * @packageDocumentation
 *
 * What the levels module needs from outside it: the catalogue's word on which
 * tier a check belongs to. The composition root satisfies the port with the
 * checks module's catalogue.
 */

/** Finds a check of the catalogue, to tell its tier. */
export interface CheckTiers {
  /**
   * The check with this id.
   *
   * @param id - the check's id
   * @returns the check's tier, or undefined when there is no such check
   */
  findCheck(id: string): { readonly tier: string } | undefined;
}
