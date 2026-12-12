/**
 * Start connecting GitHub: sends the signed-in person to GitHub, either to
 * approve the app (`/auth/github/link`) or to install it on their account or
 * organisation (`?install=1`). A one-time `state` is kept in a short-lived
 * cookie for the callback to check. Someone not signed in is sent to sign in
 * first, because the GitHub account is linked to the Google one they signed in
 * with.
 */

import { NextResponse } from 'next/server';
import { appOrigins } from '@/lib/cloudflare';

import { services } from '@/domain/services';
import { GITHUB_PATH, GITHUB_STATE_COOKIE } from '@/domain/modules/github';
import { GitHubOAuthClient } from '@/domain/modules/client';
import { GitHubAppClient } from '@/lib/github';
import { getCurrentUser } from '@/domain/shell/session';

/** How long the one-time state cookie lives, in seconds. */
const STATE_TTL_SECONDS = 600;

export async function GET(request: Request): Promise<NextResponse> {
  const origin = appOrigins.of(request);
  const { config } = services().github;
  if (!config) {
    return NextResponse.redirect(`${origin}${GITHUB_PATH}?error=unavailable`);
  }
  if (!(await getCurrentUser(request.headers))) {
    return NextResponse.redirect(
      `${origin}/auth/login?returnTo=${encodeURIComponent(GITHUB_PATH)}`,
    );
  }
  const state = `github.${crypto.randomUUID()}`;
  const install = new URL(request.url).searchParams.has('install');
  const target = install
    ? new GitHubAppClient(config).installUrl(state)
    : new GitHubOAuthClient(config).authUrl({
        redirectUri: `${origin}/auth/github/link/callback`,
        state,
      });
  const response = NextResponse.redirect(target);
  response.cookies.set(GITHUB_STATE_COOKIE, state, {
    httpOnly: true,
    secure: origin.startsWith('https:'),
    sameSite: 'lax',
    path: '/',
    maxAge: STATE_TTL_SECONDS,
  });
  return response;
}
