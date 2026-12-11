/**
 * @packageDocumentation
 *
 * `POST /oauth/register`: the dynamic client registration of connected
 * assistants, kept on the path they were given. Better Auth registers the
 * client; this route only hands the request over.
 */

import { legacyPreflight } from '@/domain/modules/identity';
import { services } from '@/domain/services';

/**
 * Register a public client, the way Better Auth does at `/oauth2/register`.
 *
 * @param request - the registration as it arrived
 * @returns Better Auth's answer
 */
export const POST = async (request: Request): Promise<Response> =>
  services().identity.forward(request, '/oauth2/register');

/** The CORS preflight of the registration. */
export const OPTIONS = (): Response => legacyPreflight();
