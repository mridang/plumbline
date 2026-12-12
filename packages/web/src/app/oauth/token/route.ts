/**
 * @packageDocumentation
 *
 * `POST /oauth/token`: the token endpoint on the path assistants were given.
 * Better Auth redeems the code or refresh token; this route only hands the
 * request over.
 */

import { LegacyPaths } from '@/domain/modules/identity';
import { services } from '@/domain/services';

const legacyPaths = new LegacyPaths();

/**
 * Trade an authorization code or a refresh token for tokens, at Better Auth's
 * `/oauth2/token`.
 *
 * @param request - the token request as it arrived
 * @returns Better Auth's answer
 */
export const POST = async (request: Request): Promise<Response> =>
  services().identity.forward(request, '/oauth2/token');

/** The CORS preflight of the token endpoint. */
export const OPTIONS = (): Response => legacyPaths.legacyPreflight();
