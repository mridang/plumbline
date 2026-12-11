/**
 * @packageDocumentation
 *
 * `/.well-known/oauth-authorization-server` (RFC 8414) at the site root, where
 * connected assistants looked before. Better Auth writes the document; it is
 * the same document as the one under `/api/auth`.
 */

import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import { services } from '@/domain/services';

/** Metadata is public and safe for any page to read. */
const CORS = { 'Access-Control-Allow-Origin': '*' };

export const GET = async (request: Request): Promise<Response> =>
  oauthProviderAuthServerMetadata(services().identity.instance, { headers: CORS })(
    request,
  );

export const OPTIONS = (): Response =>
  new Response(null, { status: 204, headers: CORS });
