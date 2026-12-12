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
import type { User } from '@/domain/modules/identity';

export const dynamic = 'force-dynamic';

/** The API that reads the signed-in person's account. */
const userSelf = new Api<{ readonly user: User }>({
  origin: (request) => appOrigins.of(request),
  auth: {
    authenticate: async (request) => ({
      user: await services().guards.api.user(request),
    }),
  },
}).on('GET', {
  headers: { 'Cache-Control': 'private, no-cache' },
  handle: ({ caller }) => caller.user,
  view: (user: User) => services().identity.account.userResource(user),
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
    const auth = await services().guards.api.requireUser(request);
    if (!auth.ok) {
      return auth.response;
    }
    const user = auth.value;
    const ended = await services().identity.instance.api.signOut({
      headers: request.headers,
      asResponse: true,
    });
    await services().eraseAccountData.erase(user.id);
    services().identity.account.afterDeleted(user);
    return new NextResponse(null, {
      status: 204,
      headers: services().identity.cookiesOf(ended),
    });
  },
});

export const { GET, PATCH } = userSelf.handlers();
export const { DELETE } = deleteAccount.handlers();
