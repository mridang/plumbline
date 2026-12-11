/**
 * @packageDocumentation
 *
 * What the tools that act on one of the user's domains share: reading the
 * `domain` argument, finding the domain it names, and naming a report.
 *
 * Finding a domain has to behave the same whether the assistant is reading one
 * or changing it, so it lives here rather than in whichever tool needed it
 * first.
 */

import { toolArgs, toolResults } from '@/lib/mcp';
import type { ToolArgs, ToolResult } from '@/lib/mcp';

import type {
  Domain,
  DomainRepository,
  DomainsService,
} from '@/domain/modules/domains';
import type { User } from '@/domain/modules/identity';
import type {
  ReportRepository,
  ReportsService,
} from '@/domain/modules/reports';

/** A domain argument read as a host, or the answer to give when it is not one. */
export type HostOrRefusal =
  { readonly host: string } | { readonly refusal: ToolResult<never> };

/** Finds the user's domains and reports for the tools that name them. */
export class ToolDomainFinder {
  readonly #domains: DomainRepository;
  readonly #reports: ReportRepository;
  readonly #domainResources: DomainsService;
  readonly #reportResources: ReportsService;

  /**
   * Make the finder.
   *
   * @param domains - the user's domains
   * @param reports - the stored reports
   * @param domainResources - reads host and id arguments
   * @param reportResources - reads report ids
   */
  public constructor(
    domains: DomainRepository,
    reports: ReportRepository,
    domainResources: DomainsService,
    reportResources: ReportsService,
  ) {
    this.#domains = domains;
    this.#reports = reports;
    this.#domainResources = domainResources;
    this.#reportResources = reportResources;
  }

  /** The host a `domain` argument names. */
  public hostOf(args: ToolArgs): HostOrRefusal {
    const parsed = this.#domainResources.parseHost(args['domain'], 'domain');
    return parsed.ok
      ? { host: parsed.value }
      : { refusal: toolResults.errorResult(parsed.errors.join(' ')) };
  }

  /**
   * One of the user's domains by the `domain` argument (a host, a URL on it or
   * the domain's id), or the answer to give when they have none like it.
   */
  public async ownDomain(
    user: Readonly<User>,
    args: ToolArgs,
  ): Promise<
    { readonly domain: Domain } | { readonly refusal: ToolResult<never> }
  > {
    const raw = toolArgs.stringArg(args['domain']);
    if (this.#domainResources.isDomainId(raw)) {
      const byId = await this.#domains.getDomain(user.id, raw);
      if (byId) {
        return { domain: byId };
      }
    }
    const host = this.hostOf(args);
    if ('refusal' in host) {
      return host;
    }
    const domain = await this.#domains.findDomainByHost(user.id, host.host);
    return domain
      ? { domain }
      : {
          refusal: toolResults.errorResult(
            `${host.host} is not one of the user's domains. Use list_domains to see them.`,
          ),
        };
  }

  /** The newest report when no id is given, otherwise the one the id names. */
  public async namedReport(userId: number, domainId: string, id: string) {
    if (id === '') {
      return this.#reports.latestReport(userId, domainId);
    }
    return this.#reportResources.isReportId(id)
      ? this.#reports.getReport(userId, domainId, id)
      : undefined;
  }
}

/** How the person runs the checks themselves, which a refusal points them at. */
export const CLI_COMMAND = 'npx @mridang/plumbline scan';
