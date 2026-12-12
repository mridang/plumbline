/**
 * @packageDocumentation
 *
 * Domains on the wire: the representation `/api/domains` sends, and checking
 * what a client posts to add a domain or to choose its checks.
 */

import { ApiError } from '@/lib/api';
import { DomainRepository } from './repository';
import { SiteReconciler } from './reconciler';
import type { AddressReader, CheckSelection } from './ports';
import type { Domain } from './repository';
import type { Database } from '@/lib/cloudflare';

/** A single trailing dot, as in a fully qualified host name. */
const TRAILING_DOT = /\.$/u;

/** A UUID, as the domain ids are. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** A domain as the API shows it. */
export interface DomainResource {
  readonly id: string;
  /** The host name, such as `example.com`. */
  readonly host: string;
  /** Whether every check runs (then `checks` lists them all, including ones added later). */
  readonly all_checks: boolean;
  /** The ids of the checks that run for the domain. */
  readonly checks: readonly string[];
  readonly created_at: string;
  readonly updated_at: string;
}

/** What checking an input came to: the value, or what was wrong with it. */
export type Parsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

/** The longest list of check ids or groups taken in one request. */
const MAX_NAMES = 500;

/** Reads and writes domains on the wire, and finds the domain a request names. */
export class DomainsService {
  /** The stored domains. */
  public readonly repository: DomainRepository;
  /** Settles a repository's sites from what its sources say. */
  public readonly reconciler: SiteReconciler;
  readonly #targets: AddressReader;
  readonly #checks: CheckSelection;
  readonly #domains: DomainRepository;

  /**
   * Make the service.
   *
   * @param targets - reads the address a host is taken from
   * @param checks - the checks a domain may choose from
   * @param db - the database the domains are stored in
   */
  public constructor(
    targets: AddressReader,
    checks: CheckSelection,
    db: Database,
  ) {
    this.#targets = targets;
    this.#checks = checks;
    this.repository = new DomainRepository(db);
    this.#domains = this.repository;
    this.reconciler = new SiteReconciler(this.repository);
  }

  /**
   * The caller's domain with this id. Every endpoint under `/api/domains/{id}`
   * starts here, so a person never reaches someone else's site and a malformed
   * id is a plain "no such domain".
   *
   * @param uid - the signed-in person's id
   * @param id - the domain id from the path
   * @returns the domain
   * @throws {ApiError} a 404 when it is not a domain of theirs
   */
  public async ownedDomain(uid: number, id: string): Promise<Domain> {
    const domain = this.isDomainId(id)
      ? await this.#domains.getDomain(uid, id)
      : undefined;
    if (!domain) {
      throw ApiError.notFound('domain');
    }
    return domain;
  }

  /** The API's view of a stored domain. */
  public domainResource(domain: Readonly<Domain>): DomainResource {
    return {
      id: domain.id,
      host: domain.host,
      all_checks: domain.checks === null,
      checks: this.#checks.enabledChecks(domain.checks),
      created_at: domain.created_at,
      updated_at: domain.updated_at,
    };
  }

  /**
   * The host a person typed (a bare domain or any URL on it), lower-cased and
   * without a trailing dot, or why it is not a public domain. The same rules as
   * scanning, so a domain that can be added can be scanned.
   */
  public parseHost(raw?: unknown, field = 'host'): Parsed<string> {
    if (typeof raw !== 'string' || raw.trim() === '') {
      return { ok: false, errors: [`${field}: required.`] };
    }
    const target = this.#targets.read(raw);
    if (!target.ok) {
      return { ok: false, errors: [`${field}: ${target.reason}`] };
    }
    return { ok: true, value: target.url.hostname.replace(TRAILING_DOT, '') };
  }

  /** What is wrong with the fields of `body` that `known` does not name, one sentence each. */
  public unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[] {
    return Object.keys(body)
      .filter((name) => !known.includes(name))
      .map((name) => `${name}: is not a field of this request.`);
  }

  /** Check the body of `POST /api/domains`: a `host`. */
  public parseDomainInput(
    body: Readonly<Record<string, unknown>>,
  ): Parsed<string> {
    const stray = this.unknownFields(body, ['host']);
    return stray.length > 0
      ? { ok: false, errors: stray }
      : this.parseHost(body['host']);
  }

  /**
   * A list of check ids and group names, expanded to check ids, or what is wrong
   * with it: not a list of strings, too long, or naming something that is
   * neither a check nor a group.
   */
  public parseCheckNames(
    raw: unknown,
    field: string,
  ): Parsed<readonly string[]> {
    if (!Array.isArray(raw) || !raw.every((v) => typeof v === 'string')) {
      return {
        ok: false,
        errors: [`${field}: must be a list of check ids or group names.`],
      };
    }
    if (raw.length > MAX_NAMES) {
      return {
        ok: false,
        errors: [`${field}: at most ${MAX_NAMES} entries.`],
      };
    }
    const { ids, unknown } = this.#checks.expandSelection(
      raw.map((v: string) => v.trim()),
    );
    return unknown.length > 0
      ? {
          ok: false,
          errors: unknown
            .slice(0, 10)
            .map(
              (name) =>
                `${field}: "${name.slice(0, 80)}" is not a check or a group.`,
            ),
        }
      : { ok: true, value: ids };
  }

  /**
   * Check the body of `PATCH /api/domains/{id}` (a JSON Merge Patch): `checks`
   * is the full list of checks to run (check ids or group names), or null for
   * every check. Nothing else of a domain can be changed.
   */
  public parseDomainPatch(
    body: Readonly<Record<string, unknown>>,
  ): Parsed<readonly string[] | null> {
    const strayFields = Object.keys(body).filter((key) => key !== 'checks');
    if (strayFields.length > 0) {
      return {
        ok: false,
        errors: strayFields.map((key) => `${key}: cannot be changed.`),
      };
    }
    if (!Object.hasOwn(body, 'checks')) {
      return { ok: false, errors: ['checks: required.'] };
    }
    if (body['checks'] === null) {
      return { ok: true, value: null };
    }
    return this.parseCheckNames(body['checks'], 'checks');
  }

  /** Whether a path segment can be a domain id (the ids are UUIDs). */
  public isDomainId(raw: string): boolean {
    return UUID_PATTERN.test(raw);
  }

  /**
   * The path of a domain.
   *
   * @param id - the domain's id
   * @returns its path
   */
  public domainPath(id: string): string {
    return `/api/domains/${id}`;
  }
}
