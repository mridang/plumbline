/**
 * @packageDocumentation
 *
 * `GET /auth/github`: sign in with GitHub, then land on `returnTo` (a path on
 * this site) or the GitHub page, where the person connects the app.
 */

import { services } from '@/domain/services';
import { GITHUB_PATH } from '@/domain/modules/github';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request) =>
  services().identity.startSignIn(request, 'github', GITHUB_PATH);
