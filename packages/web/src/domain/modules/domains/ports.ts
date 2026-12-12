/**
 * @packageDocumentation
 *
 * What the domains module needs from outside: the checks a domain may name
 * and the reading of a typed address. `src/domain/services.ts` satisfies
 * them from the checks and config modules, so domains imports neither.
 */

/** What a list of check ids and group names stands for once the groups are expanded. */
export interface Selection {
  /** The check ids, with every group expanded into its checks. */
  readonly ids: readonly string[];
  /** The names that are neither a check nor a group. */
  readonly unknown: readonly string[];
}

/** The checks a domain may choose from, and how a choice is expanded. */
export interface CheckSelection {
  /**
   * The ids of the checks that run for a choice.
   *
   * @param chosen - the stored choice, or null for every check
   * @returns the check ids
   */
  enabledChecks(chosen: readonly string[] | null): string[];
  /**
   * Expand check ids and group names to check ids.
   *
   * @param names - ids and group names a client sent
   * @returns the ids, and the names that were neither
   */
  expandSelection(names: readonly string[]): Selection;
}

/** What reading an address came to: the URL it names, or why it cannot be scanned. */
export type AddressRead =
  | { readonly ok: true; readonly url: URL }
  | { readonly ok: false; readonly reason: string };

/** Reads the address a host is taken from, by the same rules as scanning. */
export interface AddressReader {
  /**
   * Read a typed address.
   *
   * @param input - what the person typed
   * @returns the URL it names, or why it cannot be scanned
   */
  read(input: string): AddressRead;
}
