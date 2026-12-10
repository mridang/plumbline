/**
 * @packageDocumentation
 *
 * The assistants a person has connected: the OAuth server's consents, listed
 * with the app each is for, and revoked by removing the consent together with
 * every token the app holds for that person.
 */

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  user,
} from '@/domain/db/schema';
import type { Database } from '@/domain/db';

/** An approved application as the person sees it. */
export interface ConnectedApp {
  /** The consent's id: pass it to {@link revokeConnectedApp}. */
  readonly id: string;
  /** The name the app gave itself. */
  readonly name: string;
  /** What it may do. */
  readonly scopes: readonly string[];
  /** The address the app publishes about itself, when it has one. */
  readonly uri: string | null;
  /** The picture the app publishes for itself, when it has one. */
  readonly logo: string | null;
  /** When the person approved it. */
  readonly connectedAt: Date | null;
}

/** The scopes as the library stores them: a JSON list of text. */
const ScopesSchema = z.array(z.string());

/** Reads and writes connections rows through one database. */
export class ConnectionRepository {
  constructor(private readonly db: Database) {}

  /**
   * The apps a person has approved, newest first.
   *
   * @param db - the database
   * @param uid - the app's id for the person
   * @returns their connected apps
   */
  async listConnectedApps(uid: number): Promise<ConnectedApp[]> {
    const rows = await this.db
      .select({
        id: oauthConsent.id,
        scopes: oauthConsent.scopes,
        createdAt: oauthConsent.createdAt,
        name: oauthClient.name,
        uri: oauthClient.uri,
        logo: oauthClient.icon,
      })
      .from(oauthConsent)
      .innerJoin(user, eq(user.id, oauthConsent.userId))
      .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
      .where(eq(user.appUserId, uid));
    return rows
      .map((row) => ({
        id: row.id,
        name: row.name ?? 'An app',
        scopes: ScopesSchema.catch([]).parse(JSON.parse(row.scopes)),
        uri: row.uri,
        logo: row.logo,
        connectedAt: row.createdAt,
      }))
      .toSorted(
        (a, b) =>
          (b.connectedAt?.getTime() ?? 0) - (a.connectedAt?.getTime() ?? 0),
      );
  }

  /**
   * Disconnect an app: remove the person's consent and every token the app holds
   * for them.
   *
   * @param db - the database
   * @param uid - the app's id for the person
   * @param consentId - the consent to remove
   * @returns whether the person had such a connection
   */
  async revokeConnectedApp(uid: number, consentId: string): Promise<boolean> {
    const [found] = await this.db
      .select({ clientId: oauthConsent.clientId, userId: oauthConsent.userId })
      .from(oauthConsent)
      .innerJoin(user, eq(user.id, oauthConsent.userId))
      .where(and(eq(oauthConsent.id, consentId), eq(user.appUserId, uid)))
      .limit(1);
    if (!found?.userId) {
      return false;
    }
    await this.db
      .delete(oauthAccessToken)
      .where(
        and(
          eq(oauthAccessToken.clientId, found.clientId),
          eq(oauthAccessToken.userId, found.userId),
        ),
      );
    await this.db
      .delete(oauthRefreshToken)
      .where(
        and(
          eq(oauthRefreshToken.clientId, found.clientId),
          eq(oauthRefreshToken.userId, found.userId),
        ),
      );
    await this.db.delete(oauthConsent).where(eq(oauthConsent.id, consentId));
    return true;
  }
}
