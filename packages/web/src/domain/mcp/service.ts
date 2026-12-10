/**
 * @packageDocumentation
 *
 * The MCP endpoint of the app: the server assistants connect to, and what its
 * tools answer with. The classes it is made of, the protocol server and the
 * tools, stay inside this package.
 */

import { rateStore } from '@/domain/limits';
import { systemClock } from '@/utils/clock';
import { McpHttp } from './http';
import { McpServerFactory } from './server';
import { callToolOrExplain } from './tool-calls';
import { getEnvSafe } from './env';
import { ToolAnswers } from './tool-answers';
import { ToolDomainFinder } from './tools/domain-finder';
import type { AuthService } from '@/domain/auth';
import type { Database } from '@/domain/db';
import type { DomainsService } from '@/domain/domains';
import type { ReportsService } from '@/domain/reports';
import type { Services } from '@/domain/services';

/** What the MCP endpoint is built from. */
export interface McpDependencies {
  /** The database the sign-in users and the rate limits are kept in. */
  readonly db: Database;
  /** Checks the access tokens. */
  readonly auth: AuthService;
  /** Reads host and id arguments. */
  readonly domains: DomainsService;
  /** Reads report ids. */
  readonly reports: ReportsService;
  /** The app's services, which the tools reach for when they are called. */
  readonly graph: () => Services;
}

/** The MCP endpoint and what its tools answer with. */
export class McpService {
  /** Words the answers of the tools. */
  public readonly answers: ToolAnswers;
  /** Finds the domain and report a tool call names. */
  public readonly finder: ToolDomainFinder;
  readonly #http: McpHttp;

  /**
   * Make the service.
   *
   * @param deps - what the endpoint is built from
   */
  public constructor(deps: McpDependencies) {
    this.answers = new ToolAnswers(deps.reports);
    this.finder = new ToolDomainFinder(
      deps.domains.repository,
      deps.reports.records,
      deps.domains,
      deps.reports,
    );
    this.#http = new McpHttp(
      deps.db,
      deps.auth,
      deps.auth.users,
      new McpServerFactory(async (user, params) =>
        callToolOrExplain(user, params, { graph: deps.graph }),
      ),
      () => ({
        store: () => rateStore(deps.db),
        clock: systemClock,
        random: Math.random,
      }),
      getEnvSafe,
    );
  }

  /**
   * Answer a request to the endpoint.
   *
   * @param request - the request
   * @param origin - this site's origin
   * @returns the response
   */
  public async respond(request: Request, origin: string): Promise<Response> {
    return this.#http.respond(request, origin);
  }
}
