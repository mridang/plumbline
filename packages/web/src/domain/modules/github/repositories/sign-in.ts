/**
 * @packageDocumentation
 *
 * How a person signed in: with GitHub alone, or with Google as well. Someone
 * who signed in with GitHub alone has no email of their own on file, so the
 * page shows "GitHub" in its place and offers no way to disconnect it.
 */

import { and, eq } from 'drizzle-orm';

import { account, user } from '@/domain/db/schema';
import type { Database } from '@/domain/db';

/** Reads the providers people signed in with. */
export class GithubSignInRepository {
  readonly #db: Database;

  /**
   * Make the repository.
   *
   * @param db - the database
   */
  public constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Whether the person signed in with GitHub alone: they have a GitHub account
   * linked to their sign-in and no Google one.
   *
   * @param uid - the app's id for the person
   * @returns true for a GitHub-only person
   */
  public async signedInWithGithub(uid: number): Promise<boolean> {
    const providers = await this.#db
      .select({ provider: account.providerId })
      .from(account)
      .innerJoin(
        user,
        and(eq(user.id, account.userId), eq(user.appUserId, uid)),
      );
    const kinds = new Set(providers.map((row) => row.provider));
    return kinds.has('github') && !kinds.has('google');
  }
}
