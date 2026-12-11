/**
 * @packageDocumentation
 *
 * What reports need from outside: the checks a report may name, the limit on
 * running a site by hand, and how a domain is read and addressed. The
 * composition root satisfies them.
 */

/** The outcome of reading a body: a value, or what is wrong with it. */
export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

/** The site a report or run is for, as far as reports need to know it. */
export interface Domain {
  readonly id: string;
  readonly host: string;
}

/** The checks a report may name. */
export interface CheckCatalogue {
  /** Whether the id names a check. */
  has(id: string): boolean;
  /** The check's display name, or undefined for an id that is not a check. */
  nameOf(id: string): string | undefined;
}

/** How soon a site may be run by hand again. */
export interface ManualRunLimit {
  /** Seconds to wait before the next manual run, 0 when it may run now. */
  secondsUntilNextRun(lastRunAt: string | undefined, nowMs: number): number;
  /** The wording of a wait of `seconds`. */
  waitMessage(seconds: number): string;
}

/** What reports know about how a domain is spelled in a request and a path. */
export interface DomainAddressing {
  /** A message for each field of the body that is not in `known`. */
  unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[];
  /** The path of a domain in the API. */
  domainPath(id: string): string;
}

/** Everything a {@link ReportsService} is given besides its database. */
export interface ReportsPorts {
  readonly checks: CheckCatalogue;
  readonly limit: ManualRunLimit;
  readonly domains: DomainAddressing;
}

/** Matches the name of a deployment environment against a pattern of the configuration file. */
export interface EnvironmentMatcher {
  /** Whether `name` is matched by the glob `pattern`. */
  matches(pattern: string, name: string): boolean;
}
