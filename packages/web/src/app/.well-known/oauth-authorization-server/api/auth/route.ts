/**
 * @packageDocumentation
 *
 * `/.well-known/oauth-authorization-server/api/auth` (RFC 8414): how an
 * assistant finds the OAuth server's endpoints. Better Auth writes the
 * document; the issuer lives under `/api/auth`, so this is its well-known path.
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
