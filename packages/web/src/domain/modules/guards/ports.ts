/**
 * @packageDocumentation
 *
 * What the guards need from outside them: the session store of the sign-in
 * system and the app's own users. The composition root satisfies each port
 * with an object built from the identity module's service, so this module
 * imports no other module.
 */

import type { User } from './model';

/** The session a cookie stands for, as far as the guards read it. */
export interface AuthSession {
  /** The person the session belongs to. */
  readonly user: {
    /** The sign-in system's id for the person. */
    readonly id: string;
    /** The app's own id for the person, once their record is linked. */
    readonly appUserId?: unknown;
  };
}

/** Finds the session behind a request's cookies. */
export interface AuthSessions {
  /**
   * The session the headers' cookies stand for.
   *
   * @param headers - the request's headers
   * @param live - whether to confirm with the database that the session has not been ended
   * @returns the session, or null when nobody is signed in
   */
  session(headers: Headers, live: boolean): Promise<AuthSession | null>;
}

/** The app's own users. */
export interface UserLookup {
  /**
   * The person with this id.
   *
   * @param id - the app's id for the person
   * @returns the person, or undefined
   */
  getUserById(id: number): Promise<User | undefined>;
}
