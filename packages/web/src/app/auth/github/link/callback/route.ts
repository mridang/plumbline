/**
 * GitHub's way back into the app, after the person approved it or installed
 * it. The `state` must match the cookie the round trip began with. The code is
 * traded for the person's GitHub identity, which is linked to the Google
 * account that is signed in; every installation of the app they can reach is
 * recorded as theirs; and their repositories are read in the background. Any
 * failure sends them back with a fixed flag rather than leaking details.
 */

import { NextResponse } from 'next/server';
import { services } from '@/domain/services';
import { sink } from '@/utils/log';
import { appOrigins } from '@/lib/cloudflare';

import { getDatabase } from '@/domain/db';

import { GITHUB_PATH, GITHUB_STATE_COOKIE } from '@/domain/modules/github';
import { getCurrentUser } from '@/domain/shell/session';
import type { NextRequest } from 'next/server';

/** Back to the GitHub page with the one-time cookie cleared. */
function back(origin: string, flag: string | null): NextResponse {
  const suffix = flag ? `?error=${flag}` : '';
  const response = NextResponse.redirect(`${origin}${GITHUB_PATH}${suffix}`);
  response.cookies.delete(GITHUB_STATE_COOKIE);
  return response;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = appOrigins.of(request);
  const { github } = services();
  if (!github.config) {
    return back(origin, 'unavailable');
  }
  const { searchParams } = new URL(request.url);
  const state = searchParams.get('state');
  const expected = request.cookies.get(GITHUB_STATE_COOKIE)?.value;
  if (!state || !expected || state !== expected) {
    return back(origin, 'state');
  }
  const user = await getCurrentUser(request.headers);
  if (!user) {
    return NextResponse.redirect(
      `${origin}/auth/login?returnTo=${encodeURIComponent(GITHUB_PATH)}`,
    );
  }
  const code = searchParams.get('code');
  if (!code) {
    return back(origin, 'code');
  }
  const db = getDatabase();
  try {
    const token = await github.userToken(code);
    const identity = await github.identify(token);
    if (!(await services(db).github.links.linkAccount(user.id, identity))) {
      return back(origin, 'taken');
    }
    // eslint-disable-next-line functional/no-loop-statements -- installations are saved one after another, in order
    for (const installation of identity.installations) {
      await services(db).github.links.saveInstallation(
        user.id,
        installation.id,
        installation.account,
      );
    }
    // What the person can reach is read now, so the dashboard shows them
    // the sites of every repository they can see, not only their own.
    await services(db).repositories.access.replaceAccess(
      user.id,
      await github.accessibleRepositories(token, identity.installations),
    );
  } catch (error) {
    sink.error('github sign-in failed', error);
    return back(origin, 'failed');
  }
  // Read now, not in the background: the person lands on /github straight
  // after this, and the list must already be there. A failing installation
  // is skipped inside syncAll, so this cannot fail the connection.
  const synced = await services(db).syncAccountRepositories.run(user.id);
  return back(
    origin,
    synced.failures.length > 0 && synced.repositories === 0 ? 'read' : null,
  );
}
