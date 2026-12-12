/**
 * @packageDocumentation
 *
 * `POST /oauth/revoke`: token revocation on the path assistants were given.
 * Better Auth ends the grant; this route only hands the request over.
 */

import { LegacyPaths } from '@/domain/modules/identity';
import { services } from '@/domain/services';

const legacyPaths = new LegacyPaths();

/**
 * Revoke a token, at Better Auth's `/oauth2/revoke`.
 *
 * @param request - the revocation as it arrived
 * @returns Better Auth's answer
 */
export const POST = async (request: Request): Promise<Response> =>
  services().identity.forward(request, '/oauth2/revoke');

/** The CORS preflight of the revocation endpoint. */
export const OPTIONS = (): Response => legacyPaths.legacyPreflight();
