/**
 * @packageDocumentation
 *
 * Better Auth's endpoints: the Google and GitHub callbacks, the OAuth server
 * (authorize, token, revoke, keys) and sign-out, all under `/api/auth`.
 */

import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/**
 * Hand a request to the auth instance of this request.
 *
 * @param request - the request
 * @returns the answer
 */
const handle = async (request: Request): Promise<Response> =>
  services().auth.instance.handler(request);

export const GET = handle;
export const POST = handle;
