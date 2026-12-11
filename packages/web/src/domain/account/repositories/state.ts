import { eq } from 'drizzle-orm';

import { oauthConsent, user } from '@/domain/db/schema';
import type { Database } from '@/domain/db';
import type { GithubRepository } from '@/domain/modules/github';

/** Reads and writes account state rows through one database. */
export class AccountStateRepository {
  constructor(
    private readonly db: Database,
    private readonly github: GithubRepository,
  ) {}

  /**
   * What the account menu needs to word its entries: whether the person has
   * linked GitHub and whether an assistant is approved. Two indexed single-row
   * reads, run together once per page render (the header already loads the user).
   *
   * @param db - the database
   * @param userId - the app's id for the person
   * @returns what is connected
   */
  async connectionState(
    userId: number,
  ): Promise<{ github: boolean; assistants: boolean }> {
    const [link, consents] = await Promise.all([
      this.github.getLink(userId),
      this.db
        .select({ id: oauthConsent.id })
        .from(oauthConsent)
        .innerJoin(user, eq(user.id, oauthConsent.userId))
        .where(eq(user.appUserId, userId))
        .limit(1),
    ]);
    return { github: link !== undefined, assistants: consents.length > 0 };
  }
}
