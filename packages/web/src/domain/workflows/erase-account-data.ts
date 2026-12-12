/**
 * @packageDocumentation
 *
 * Erasing a person from the database. Used by account deletion: everything
 * plumbline keeps about someone is keyed by their user id, and all of it goes
 * together, in one transaction, so a failure part-way leaves the account whole
 * rather than half erased.
 *
 * This is a read-model-style exception to the rule that a workflow touches no
 * table: it deletes rows of every module's tables in one batch, as before and
 * unchanged, because the erase has to be atomic across them. It is listed in
 * the pull request for follow-up.
 */

import { eq, inArray } from 'drizzle-orm';

import {
  domains,
  githubInstallations,
  githubLinks,
  githubRepos,
  liveEvents,
  pushSubscriptions,
  reports,
  suiteRuns,
  userRepositories,
  users,
  account,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
  session,
  user,
} from '@/domain/db/schema';
import type { Database } from '@/lib/cloudflare';

/** Erases the rows kept about a person. */
export class EraseAccountData {
  constructor(private readonly db: Database) {}

  /**
   * Delete the user row and every row that hangs off it: their domains and the
   * reports of those domains, their run history, the GitHub account they
   * connected (with its installations, repositories and the access it gave), and
   * their sign-in (sessions and linked accounts) and the connections they gave to
   * assistants (consents, with the tokens behind them). A repository's switch for its checks belongs to the
   * repository, not to the person, and stays.
   */
  async erase(userId: number): Promise<void> {
    const signedInAs = this.db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.appUserId, userId));
    await this.db.batch([
      this.db
        .delete(oauthAccessToken)
        .where(inArray(oauthAccessToken.userId, signedInAs)),
      this.db
        .delete(oauthRefreshToken)
        .where(inArray(oauthRefreshToken.userId, signedInAs)),
      this.db
        .delete(oauthConsent)
        .where(inArray(oauthConsent.userId, signedInAs)),
      this.db.delete(session).where(inArray(session.userId, signedInAs)),
      this.db.delete(account).where(inArray(account.userId, signedInAs)),
      this.db.delete(user).where(eq(user.appUserId, userId)),
      this.db
        .delete(reports)
        .where(
          inArray(
            reports.domain_id,
            this.db
              .select({ id: domains.id })
              .from(domains)
              .where(eq(domains.user_id, userId)),
          ),
        ),
      this.db.delete(liveEvents).where(eq(liveEvents.user_id, userId)),
      this.db
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.user_id, userId)),
      this.db.delete(suiteRuns).where(eq(suiteRuns.user_id, userId)),
      this.db.delete(githubRepos).where(eq(githubRepos.user_id, userId)),
      this.db
        .delete(githubInstallations)
        .where(eq(githubInstallations.user_id, userId)),
      this.db.delete(githubLinks).where(eq(githubLinks.user_id, userId)),
      this.db
        .delete(userRepositories)
        .where(eq(userRepositories.user_id, userId)),
      this.db.delete(domains).where(eq(domains.user_id, userId)),
      this.db.delete(users).where(eq(users.id, userId)),
    ]);
  }
}
