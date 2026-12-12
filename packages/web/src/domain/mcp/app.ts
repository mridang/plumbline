/**
 * @packageDocumentation
 *
 * What this app's connector has of its own, read by the shared OAuth and MCP
 * code (`lib/oauth/`, `lib/mcp/`): the names of its two scopes and what they
 * allow in words, the name its protected resource goes by, which scopes it
 * offers and what its own failures mean. Everything in those libraries is the
 * same in every app.
 *
 * What a single tool forgives or advertises is not here: a tool carries that
 * itself, in `tools/<tool>.ts`.
 */

import { BackendFailureError } from '@/lib/mcp';
import { SCOPE_READ, SCOPE_WRITE, McpScopes } from '@/domain/modules/identity';
import { SITE_URL } from '@/domain/shell/site';

const mcpScopes = new McpScopes();

/** Where the MCP endpoint is: the resource an access token is issued for. */
export const MCP_RESOURCE = mcpScopes.mcpResource(SITE_URL);

/** What each scope lets the app do, in plain words, for the approval screen. */
export const SCOPE_TEXT = {
  [SCOPE_READ]:
    'See your domains, the checks chosen for them and their reports',
  [SCOPE_WRITE]: 'Remove sites, and choose which checks run',
};

/**
 * What a read-only connection may still do, in a few words, for the approval
 * screen's choice to allow less than the app asked for ("Read only: …, but
 * change nothing").
 */
export const READ_ONLY_TEXT = 'see domains and reports';

/** The name of the protected resource, in its RFC 9728 metadata. */
export const RESOURCE_NAME = 'Plumbline domains';

/**
 * The scopes this app offers. A scope that is named above but left out here is
 * understood and never granted, so a call that needs it is refused.
 */
export const SUPPORTED_SCOPES = [SCOPE_READ, SCOPE_WRITE] as const;

/**
 * The failures of this app's own making that an assistant can act on, as the
 * words to tell it, or undefined when the failure is not one of them.
 *
 * It lives here rather than in the call path because what can go wrong is the
 * app's own business: every app's `tool-calls.ts` is the same file. A failure of
 * a named service is already recorded by the time this is asked; this only
 * words what the assistant is told, which for this app names the site to open.
 */
export function explainFailure(error: unknown): string | undefined {
  return error instanceof BackendFailureError
    ? `Something went wrong with ${error.service}, so that did not work. Try again in a minute; if it keeps failing, tell the user to open ${SITE_URL}.`
    : undefined;
}

export { SCOPE_READ, SCOPE_WRITE } from '@/domain/modules/identity';
