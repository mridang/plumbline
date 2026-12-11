/**
 * @packageDocumentation
 *
 * `/.well-known/oauth-protected-resource` (RFC 9728): says which OAuth server
 * protects the MCP endpoint and which scopes it understands. Clients ask for it
 * at the site root or with the resource's path (`/mcp`) added.
 */

import { MCP_RESOURCE } from '@/domain/auth';
import { SCOPE_READ, SCOPE_WRITE } from '@/domain/mcp';
import { SITE_NAME, SITE_URL } from '@/domain/shell/site';

/** Metadata is public and safe for any page to read. */
const CORS = { 'Access-Control-Allow-Origin': '*' };

interface Context {
  readonly params: Promise<{ readonly path?: readonly string[] }>;
}

export async function GET(
  _request: Request,
  { params }: Context,
): Promise<Response> {
  const { path } = await params;
  const asked = (path ?? []).join('/');
  return asked === '' || asked === 'mcp'
    ? Response.json(
        {
          resource: MCP_RESOURCE,
          authorization_servers: [`${SITE_URL}/api/auth`],
          scopes_supported: [SCOPE_READ, SCOPE_WRITE],
          bearer_methods_supported: ['header'],
          resource_name: SITE_NAME,
        },
        { headers: { ...CORS, 'Cache-Control': 'no-store' } },
      )
    : Response.json({ error: 'not_found' }, { status: 404, headers: CORS });
}

export const OPTIONS = (): Response =>
  new Response(null, { status: 204, headers: CORS });
