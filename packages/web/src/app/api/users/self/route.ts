/**
 * The signed-in user. `self` stands for whoever the session belongs to.
 *
 *   GET    /api/users/self   their account
 *   PATCH  /api/users/self   not answered: there is no preference to change (405)
 *   DELETE /api/users/self   delete the account and everything kept about it.
 *
 * DELETE has its own API because it does not read the caller the way GET does:
 * it checks the session in its handler, and clears the session cookie with its
 * 204.
 */

import { NextResponse } from 'next/server';

import { appOrigins } from '@/lib/cloudflare';
import { Api } from '@/lib/api';
import { services } from '@/domain/services';
import type { User } from '@/domain/auth';

export const dynamic = 'force-dynamic';

/** The API that reads the signed-in person's account. */
const userSelf = new Api<{ readonly user: User }>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => ({
      user: await services().auth.user(request),
    }),
  },
}).on('GET', {
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: ({ caller }) => caller.user,
  view: (user: User) => services().account.userResource(user),
});

/**
 * Delete the account and everything kept about it, and end the session. The
 * caller is checked inside the handler, so a refusal is the one `requireUser`
 * gives, and the session cookie is cleared with the 204.
 */
const deleteAccount = new Api<null>({
  origin: (request) => appOrigins.of(request),
  auth: { authenticate: () => null },
}).on('DELETE', {
  handle: async ({ request }) => {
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
  },
});

export const { GET, PATCH } = userSelf.handlers();
export const { DELETE } = deleteAccount.handlers();
