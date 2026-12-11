/**
 * @packageDocumentation
 *
 * What the domains need from outside: the checks they may name and the
 * reading of an address. The composition root satisfies them.
 */

/** What a list of check ids and group names stands for. */
export interface Selection {
  /** The check ids, with every group expanded into its checks. */
  readonly ids: readonly string[];
  /** The names that are neither a check nor a group. */
  readonly unknown: readonly string[];
}

/** The checks a domain may choose from. */
export interface CheckSelection {
  /** The ids of the checks that run for a choice, or every check for null. */
  enabledChecks(chosen: readonly string[] | null): string[];
  /** Check ids and group names expanded to check ids. */
  expandSelection(names: readonly string[]): Selection;
}

/** What reading an address came to. */
export type AddressRead =
  | { readonly ok: true; readonly url: URL }
  | { readonly ok: false; readonly reason: string };

/** Reads the address a host is taken from. */
export interface AddressReader {
  /** The URL a typed address names, or why it cannot be scanned. */
  read(input: string): AddressRead;
}
