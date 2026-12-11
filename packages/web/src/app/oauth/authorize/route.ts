/**
 * @packageDocumentation
 *
 * `GET /oauth/authorize`: the authorization request on the path assistants
 * were given. This path has no page of its own any more, so Better Auth
 * answers it: a signed-out person is sent to sign in, and then to the consent
 * page.
 */

import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/**
 * Start an authorization request, at Better Auth's `/oauth2/authorize`.
 *
 * @param request - the request as it arrived, with its query string
 * @returns Better Auth's answer, usually a redirect
 */
export const GET = async (request: Request): Promise<Response> =>
  services().identity.forward(request, '/oauth2/authorize');
