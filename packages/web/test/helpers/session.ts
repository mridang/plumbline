import { serializeSignedCookie } from 'better-call';
import { services } from '@/domain/services';
import type { DatabaseSync } from 'node:sqlite';

/** The Worker settings the sign-in code needs; a test installs them with the database. */
export const AUTH_ENV = {
  SESSION_SECRET: 'test-session-secret-value-0123456789',
  GOOGLE_OAUTH_CLIENT_ID: 'client-id',
  GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
} satisfies Readonly<Record<string, unknown>>;

/**
 * Sign a person in for a test: make Better Auth's sign-in user (once) and a session for
 * the app's user `user.id` (who must already be in `users`), and return the
 * `Cookie` header a browser would send. It runs the real library over the
 * test database, so what it makes is what a real sign-in makes.
 *
 * @param user - the app's user
 * @returns the `Cookie` header value
 */
export async function signedInCookie(
  user: Readonly<{ id: number; email?: string }>,
): Promise<string> {
  const context = await services().identity.instance.$context;
  const email = user.email ?? `user${user.id}@example.com`;
  const existing = await context.internalAdapter.findUserByEmail(email, {
    includeAccounts: false,
  });
  const created =
    existing?.user ??
    (await context.internalAdapter.createUser(
      { name: 'Test', email, emailVerified: true, appUserId: user.id },
      { method: 'admin' },
    ));
  const session = await context.internalAdapter.createSession(created.id);
  const cookie = context.authCookies.sessionToken;
  const signed = await serializeSignedCookie(
    cookie.name,
    session.token,
    context.secret,
  );
  return signed.split(';', 1)[0] ?? '';
}

/**
 * Make the app's user `id` and sign them in, returning the `Cookie` header a
 * browser would send.
 *
 * @param raw - the test database
 * @param id - the app's user id
 * @param email - their email; `user<id>@example.com` when not given
 * @returns the `Cookie` header value
 */
export async function signUp(
  raw: DatabaseSync,
  id: number,
  email = `user${id}@example.com`,
): Promise<string> {
  raw
    .prepare(
      "INSERT OR IGNORE INTO users (id, email, created_at, updated_at) VALUES (?, ?, 'now', 'now')",
    )
    .run(id, email);
  return signedInCookie({ id, email });
}

/**
 * The Worker settings that make a page render as the person with this `Cookie`
 * header (or as nobody, for null): the page asks for the request's headers and
 * is given these.
 *
 * @param cookie - the `Cookie` header value, or null for nobody
 * @param extra - other headers the request carries
 * @returns the settings to add to the test's Worker environment
 */
export function pageSession(
  cookie: () => string | null,
  extra: Readonly<Record<string, string>> = {},
) {
  return {
    requestHeaders: async () => {
      const value = cookie();
      return new Headers({ ...extra, ...(value ? { cookie: value } : {}) });
    },
  };
}
