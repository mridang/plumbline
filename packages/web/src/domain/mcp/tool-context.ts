/**
 * @packageDocumentation
 *
 * What this app hands its tools, and how it answers the two questions the MCP
 * library asks of every app: which scopes it offers, and which of its own
 * failures are worth explaining to an assistant.
 */

import { ReadWriteScopes } from '@/lib/mcp';
import { SCOPE_READ, SCOPE_WRITE, explainFailure } from './app';
import type { FailureExplainer } from '@/lib/mcp';
import type { DomainListData, ReportData } from './ui-types';
import type { User } from '@/domain/modules/identity';
import type { ToolServices } from './tool-services';
import type { Services } from '@/domain/services';

/**
 * What every tool in this app is given: who is calling, and the outside things
 * the tools reach for. The services are handed over by `ToolServices` when a
 * tool asks for them.
 */
export interface ToolContext {
  readonly user: Readonly<User>;
  readonly services: ToolServices;
  /** The app's services over the database the tool asked for, built once per call. */
  readonly graph: () => Services;
}

/**
 * The context for a call.
 * @param user - Who is calling.
 * @param toolServices - What this app's tools reach for.
 */
export function toolContext(
  user: Readonly<User>,
  toolServices: ToolServices,
): ToolContext {
  // eslint-disable-next-line functional/no-let -- the graph is built on first use and reused for the rest of the call
  let graph: Services | undefined;
  return {
    user,
    services: toolServices,
    graph: () => (graph ??= toolServices.graph()),
  };
}

/**
 * What this app's tools return as structured content: whatever the report view
 * or the domain-list view draws. A tool that answers in words alone returns
 * none.
 */
export type ToolContent = ReportData | DomainListData;

/** Which sign-in a call needs, by what the tool says about its own effects. */
export const TOOL_SCOPES = new ReadWriteScopes(SCOPE_READ, SCOPE_WRITE);

/** How this app words what an assistant is told about a failure. */
export const TOOL_FAILURES: FailureExplainer = { explain: explainFailure };
