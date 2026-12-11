/**
 * @packageDocumentation
 *
 * `GET /auth/github/callback`: where GitHub sends the browser back after a
 * sign-in. The path is the one registered with GitHub, so Better Auth's GitHub
 * callback handles the request here. Linking a GitHub account uses its own
 * callback under `/auth/github/link`.
 */

import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request): Promise<Response> =>
  services().identity.callback(request, 'github');
