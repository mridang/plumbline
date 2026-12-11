/**
 * @packageDocumentation
 *
 * `GET /auth/login`: sign in with Google, then land on `returnTo` (a path on
 * this site) or the dashboard.
 */

import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request) =>
  services().identity.startSignIn(request, 'google');
