/**
 * @packageDocumentation
 *
 * `GET /auth/callback`: where Google sends the browser back after consent. The
 * path is the one registered with Google, so Better Auth's Google callback
 * handles the request here.
 */

import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request): Promise<Response> =>
  services().identity.callback(request, 'google');
