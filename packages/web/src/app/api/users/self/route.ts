/**
 * The signed-in user. `self` stands for whoever the session belongs to.
 *
 *   GET    /api/users/self   their account
 *   PATCH  /api/users/self   change a preference, where the app has any
 *   DELETE /api/users/self   delete the account and everything kept about it.
 *
 * GET and PATCH are answered by the controller, which decides which of them it
 * registers; one it does not register is undefined here, and Next answers 405
 * for it. DELETE is a plain handler because it clears the session cookie, which
 * the controller's JSON pipeline does not express.
 */

import { NextResponse } from 'next/server';

import { appOrigins } from '@/lib/cloudflare';
import { ApiController } from '@/lib/api';
import { services } from '@/domain/services';
import type { User } from '@/domain/auth';

export const dynamic = 'force-dynamic';

/** The controller of `/api/users/self`. */
const userSelf = new ApiController<{ readonly user: User }>({
  origin: (request) => appOrigins.of(request),
  context: async (request) => ({
    user: await services().auth.user(request),
  }),
}).on({
  method: 'GET',
  headers: { 'Cache-Control': 'private, no-cache' },
  view: (user: User) => services().account.userResource(user),
  handle: ({ ctx }) => ctx.user,
});

export const { GET, PATCH } = userSelf.handlers();

/**
 * Delete the account and everything kept about it, and end the session.
 *
 * @param request - the request
 * @returns 204 with the session cookie cleared, or the refusal
 */
export async function DELETE(request: Request): Promise<Response> {
  const auth = await services().auth.requireUser(request);
  if (!auth.ok) {
    return auth.response;
  }
  const user = auth.value;
  const ended = await services().auth.instance.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  await services().account.data.deleteAccountData(user.id);
  services().account.afterDeleted(user);
  return new NextResponse(null, {
    status: 204,
    headers: services().auth.cookiesOf(ended),
  });
}
