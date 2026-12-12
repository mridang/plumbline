/**
 * @packageDocumentation
 *
 * `/.well-known/openid-configuration/api/auth`: the same server's OpenID
 * Connect description, for clients that look there first.
 */

import { oauthProviderOpenIdConfigMetadata } from '@better-auth/oauth-provider';
import { services } from '@/domain/services';

/** Metadata is public and safe for any page to read. */
const CORS = { 'Access-Control-Allow-Origin': '*' };

export const GET = async (request: Request): Promise<Response> =>
  oauthProviderOpenIdConfigMetadata(services().identity.instance, {
    headers: CORS,
  })(request);

export const OPTIONS = (): Response =>
  new Response(null, { status: 204, headers: CORS });
