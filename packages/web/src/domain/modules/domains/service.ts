/**
 * @packageDocumentation
 *
 * Domains on the wire: the representation `/api/domains` sends, and checking
 * what a client posts to add a domain or to choose its checks. Domains are
 * the sites a person keeps an eye on; the stored form is in `repository.ts`.
 */

import { ApiError } from '@/lib/api';
import { DomainRepository } from './repository';
import type { AddressReader, CheckSelection } from './ports';
import type { Domain, DomainResource, Parsed } from './model';
import type { Database } from '@/lib/cloudflare';

/** A single trailing dot, as in a fully qualified host name. */
const TRAILING_DOT = /\.$/u;

/** A UUID, as the domain ids are. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** The longest list of check ids or groups taken in one request. */
const MAX_NAMES = 500;

/**
 * Reads and writes domains on the wire, and finds the domain a request
 * names. It checks what a client sends with the same rules the scanner
 * uses for addresses, so a domain that can be added can be scanned.
 */
export class DomainsService {
  /** The stored domains, for code that works on the table directly. */
  public readonly repository: DomainRepository;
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

  /**
   * The API's view of a stored domain.
   *
   * @param domain - the stored domain
   * @returns what `/api/domains` sends for it
   */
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
   *
   * @param raw - what the client sent
   * @param field - the name to report errors against
   * @returns the host, or what is wrong with it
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

  /**
   * What is wrong with the fields of `body` that `known` does not name.
   *
   * @param body - the request body
   * @param known - the field names the endpoint accepts
   * @returns one sentence for each unknown field
   */
  public unknownFields(
    body: Readonly<Record<string, unknown>>,
    known: readonly string[],
  ): string[] {
    return Object.keys(body)
      .filter((name) => !known.includes(name))
      .map((name) => `${name}: is not a field of this request.`);
  }

  /**
   * Check the body of `POST /api/domains`, which is a `host`.
   *
   * @param body - the request body
   * @returns the host, or what is wrong with the body
   */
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
   *
   * @param raw - what the client sent
   * @param field - the name to report errors against
   * @returns the check ids, or what is wrong with the list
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
   *
   * @param body - the request body
   * @returns the check ids, null for every check, or what is wrong with the body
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

  /**
   * Whether a path segment can be a domain id, since the ids are UUIDs.
   *
   * @param raw - the path segment
   * @returns whether it has the shape of an id
   */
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
