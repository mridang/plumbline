/**
 * @packageDocumentation
 *
 * What identity reads and writes in its tables: the app's own record of a
 * person (`users`, made on their first sign-in), which providers they signed
 * in with, whether they connected GitHub or an assistant, and the assistants
 * they approved and may revoke. Who they are to the sign-in system (sessions,
 * linked Google and GitHub accounts) is Better Auth's; their domains and
 * reports live in tables of their own.
 */

import { eq, sql, and } from 'drizzle-orm';
import { z } from 'zod';
import {
  users,
  oauthConsent,
  user,
  oauthAccessToken,
  oauthClient,
  oauthRefreshToken,
  account,
} from './schema';
import type { Database } from '@/lib/cloudflare';
import type { GithubLinkLookup } from './ports';

/** A full user row. */
export type User = typeof users.$inferSelect;

/** Reads and writes users rows through one database. */
export class UserRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the users are kept in
   */
  constructor(private readonly db: Database) {}

  /**
   * The record for a person who has just signed in for the first time: the one
   * already kept under the same email (people from before the move to Better
   * Auth keep their domains), or a new one.
   *
   * @param db - the database
   * @param input - what the sign-in said about them
   * @returns their record
   */
  async claimUser(
    input: Readonly<{ email: string; name?: string; picture?: string }>,
  ): Promise<User> {
    const [existing] = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${input.email})`)
      .limit(1);
    if (existing) {
      return existing;
    }
    const at = new Date().toISOString();
    const [row] = await this.db
      .insert(users)
      .values({
        email: input.email,
        name: input.name ?? null,
        picture: input.picture ?? null,
        created_at: at,
        updated_at: at,
      })
      .returning();
    if (!row) {
      throw new Error('Saving the user returned no row');
    }
    return row;
  }

  /**
   * Fetch a user by primary key.
   *
   * @param db - the database
   * @param id - the user's id
   * @returns the user, or undefined when there is none
   */
  async getUserById(id: number): Promise<User | undefined> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row;
  }
}

/** Reads and writes account state rows through one database. */
export class AccountStateRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the consents are kept in
   * @param github - tells whether a person linked GitHub
   */
  constructor(
    private readonly db: Database,
    private readonly github: GithubLinkLookup,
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
      this.github.hasLink(userId),
      this.db
        .select({ id: oauthConsent.id })
        .from(oauthConsent)
        .innerJoin(user, eq(user.id, oauthConsent.userId))
        .where(eq(user.appUserId, userId))
        .limit(1),
    ]);
    return { github: link, assistants: consents.length > 0 };
  }
}

/** An approved application as the person sees it. */
export interface StoredConnectedApp {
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
  /**
   * Make the repository.
   *
   * @param db - the database the consents are kept in
   */
  constructor(private readonly db: Database) {}

  /**
   * The apps a person has approved, newest first.
   *
   * @param db - the database
   * @param uid - the app's id for the person
   * @returns their connected apps
   */
  async listConnectedApps(uid: number): Promise<StoredConnectedApp[]> {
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

/** Reads the providers people signed in with. */
export class SignInProviders {
  readonly #db: Database;

  /**
   * Make the reader.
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
