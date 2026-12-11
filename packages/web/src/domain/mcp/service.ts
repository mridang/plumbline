/**
 * @packageDocumentation
 *
 * The MCP endpoint of the app: the server assistants connect to, and what its
 * tools answer with. The classes it is made of, the protocol server and the
 * tools, stay inside this package.
 */

import { requireMcpAuth } from '@better-auth/mcp';
import { eq } from 'drizzle-orm';
import { rateStore } from '@/domain/shell/limits';
import { OriginPolicy, McpEndpoint } from '@/lib/mcp';
import { user } from '@/domain/db/schema';
import { errorContext } from '@/utils/tracing';
import { errorMessage, logError } from '@/utils/log';
import { systemClock } from '@/utils/clock';
import { MCP_RESOURCE } from '@/domain/auth';
import { SCOPE_READ } from './app';
import { MAX_BODY_BYTES, checkRateLimits } from './request-limits';
import { McpServerFactory } from './server';
import { callToolOrExplain } from './tool-calls';
import { extraOrigins } from './env';
import { ToolAnswers } from './tool-answers';
import { ToolDomainFinder } from './tools/domain-finder';
import type { RateLimitDeps } from './request-limits';
import type { Token } from '@/lib/mcp';
import type { AuthService, User } from '@/domain/auth';
import type { Database } from '@/domain/db';
import type { DomainsService } from '@/domain/modules/domains';
import type { ReportsService } from '@/domain/modules/reports';
import type { Services } from '@/domain/services';

/** The browser origins of the assistants that connect to us, besides our own. */
const ASSISTANT_HOSTS: readonly string[] = [
  'claude.ai',
  'claude.com',
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'anthropic.com',
];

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
  readonly #endpoint: (origin: string) => McpEndpoint<Readonly<User>>;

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
    const servers = new McpServerFactory(async (person, params) =>
      callToolOrExplain(person, params, { graph: deps.graph }),
    );
    const rate = (): RateLimitDeps => ({
      store: () => rateStore(deps.db),
      clock: systemClock,
      random: Math.random,
    });
    this.#endpoint = (origin) =>
      new McpEndpoint<Readonly<User>>({
        origins: new OriginPolicy(ASSISTANT_HOSTS, extraOrigins),
        self: () => origin,
        guard: async (request, next) =>
          requireMcpAuth(
            deps.auth.instance,
            async (verified, claims) => next(verified, tokenOf(claims)),
            { resource: MCP_RESOURCE, challengeScopes: [SCOPE_READ] },
          )(request),
        caller: async (token) => callerOf(deps, token),
        server: (person) => servers.create(person),
        limit: async (person, body) => checkRateLimits(person, body, rate()),
        maxBodyBytes: MAX_BODY_BYTES,
        logs: {
          protocol: (error) =>
            logError({ event: 'mcp.error', error: errorMessage(error) }),
          guard: (error) =>
            logError({
              event: 'mcp.bearer_check_failed',
              error: errorMessage(error),
            }),
        },
      });
  }

  /**
   * Answer a request to the endpoint.
   *
   * @param request - the request
   * @param origin - this site's origin
   * @returns the response
   */
  public async respond(request: Request, origin: string): Promise<Response> {
    return this.#endpoint(origin).respond(request);
  }
}

/**
 * The token facts a good access token carries, as the endpoint reads them.
 *
 * @param claims - the verified claims of the access token
 * @returns the token
 */
function tokenOf(claims: {
  readonly sub?: string;
  readonly exp?: number;
  readonly [name: string]: unknown;
}): Token {
  return {
    subject: claims.sub ?? '',
    clientId: typeof claims['azp'] === 'string' ? claims['azp'] : '',
    scopes:
      typeof claims['scope'] === 'string' ? claims['scope'].split(' ') : [],
    ...(claims.exp ? { expiresAt: claims.exp } : {}),
  };
}

/**
 * The person a good token belongs to, or undefined when nobody does. Their id
 * is recorded for the error log once they are known, before the body is read.
 *
 * @param deps - the database and the people the sign-in users are kept in
 * @param token - the good token
 * @returns the person's record
 */
async function callerOf(
  deps: McpDependencies,
  token: Token,
): Promise<Readonly<User> | undefined> {
  if (token.subject === '') {
    return undefined;
  }
  const [row] = await deps.db
    .select({ appUserId: user.appUserId })
    .from(user)
    .where(eq(user.id, token.subject))
    .limit(1);
  const caller =
    typeof row?.appUserId === 'number'
      ? await deps.auth.users.getUserById(row.appUserId)
      : undefined;
  if (caller) {
    await errorContext.set({
      'user.id': caller.id,
      'auth.method': 'mcp',
      'auth.client_id': token.clientId,
    });
  }
  return caller;
}
