/**
 * @packageDocumentation
 *
 * Server-side helpers to resolve the signed-in user in Server Components (the
 * pages behind sign-in). Identity comes from Better Auth's session cookie. They
 * only add the one thing a service must not read itself, the request's headers
 * from Next.js, and hand the rest to the session service.
 */

import { headers } from 'next/headers';

import { ambientSeams, services } from '@/domain/services';
import type { User } from '@/domain/modules/identity';

/**
 * The request headers of a page render: the ones the Worker's caller supplied
 * (a test), otherwise Next's. The headers of the request's own origin are part of them.
 *
 * @returns the headers
 */
export async function getRequestHeaders(): Promise<Headers> {
  return (ambientSeams().requestHeaders ?? headers)();
}

/**
 * The user for the current request, or null when not signed in or the session
 * was ended (the person signed out everywhere, or the account is gone).
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the user
 */
export async function getCurrentUser(
  requestHeaders?: Headers,
): Promise<User | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().guards.sessions.currentUser(source);
}

/**
 * The signed-in user's id from the session alone, with no database read.
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the id
 */
export async function getSessionUid(
  requestHeaders?: Headers,
): Promise<number | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().guards.sessions.sessionUid(source);
}

/**
 * Like {@link getSessionUid}, but also confirms the session has not been ended.
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the id
 */
export async function getLiveSessionUid(
  requestHeaders?: Headers,
): Promise<number | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().guards.sessions.liveSessionUid(source);
}
