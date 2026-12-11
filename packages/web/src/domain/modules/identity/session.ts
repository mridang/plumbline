/**
 * @packageDocumentation
 *
 * Who is signed in, read from Better Auth's session. The cookie carries a
 * short-lived signed copy of the session, so most reads need no database;
 * a read that must see a session ended elsewhere (anything that changes data
 * or hands out secrets) skips the copy and asks the database.
 */

import { errorContext } from '@/utils/tracing';
import type { BetterAuth } from './better-auth';
import type { User, UserRepository } from './repository';

/** A signed-in person. */
export interface Signed {
  /** The app's own id for the person. */
  readonly uid: number;
  /** Better Auth's id for the same person. */
  readonly authUserId: string;
}

/** Finds out who is signed in. */
export class SessionService {
  readonly #auth: BetterAuth;
  readonly #users: UserRepository;

  /**
   * Make the service.
   *
   * @param auth - Better Auth
   * @param users - the app's own users
   */
  public constructor(auth: BetterAuth, users: UserRepository) {
    this.#auth = auth;
    this.#users = users;
  }

  /**
   * The person behind a request's cookies, or null when nobody is signed in.
   *
   * @param headers - the request's headers
   * @param live - whether to confirm with the database that the session has not been ended
   * @returns who is signed in
   */
  public async signedIn(
    headers: Headers,
    live = false,
  ): Promise<Signed | null> {
    const found = await this.#auth.instance.api.getSession({
      headers,
      query: { disableCookieCache: live },
    });
    const uid = found?.user.appUserId;
    if (!found || typeof uid !== 'number') {
      return null;
    }
    await errorContext.set({ 'user.id': uid, 'auth.method': 'session' });
    return { uid, authUserId: found.user.id };
  }

  /**
   * The user for a request, or null when not signed in or the session was
   * ended (the person signed out everywhere, or the account is gone).
   *
   * @param headers - the request's headers
   * @returns the user
   */
  public async currentUser(headers: Headers): Promise<User | null> {
    const found = await this.signedIn(headers, true);
    if (!found) {
      return null;
    }
    return (await this.#users.getUserById(found.uid)) ?? null;
  }

  /**
   * The signed-in user's id from the session alone, with no database read; a
   * session ended elsewhere is still accepted until its short-lived copy
   * expires. Use {@link SessionService.liveSessionUid} for anything that
   * changes data.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async sessionUid(headers: Headers): Promise<number | null> {
    const found = await this.signedIn(headers);
    return found?.uid ?? null;
  }

  /**
   * Like {@link SessionService.sessionUid}, but also confirms the session has
   * not been ended.
   *
   * @param headers - the request's headers
   * @returns the id
   */
  public async liveSessionUid(headers: Headers): Promise<number | null> {
    const found = await this.signedIn(headers, true);
    return found?.uid ?? null;
  }
}
