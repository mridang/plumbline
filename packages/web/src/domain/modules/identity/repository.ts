/**
 * @packageDocumentation
 *
 * Repository for the `users` table: the app's own record of a person, made on
 * their first sign-in. Who they are to the sign-in system (sessions, linked
 * Google and GitHub accounts) is Better Auth's; their domains and reports live
 * in tables of their own.
 */

import { eq, sql } from 'drizzle-orm';

import { users } from './schema';
import type { Database } from '@/lib/cloudflare';

/** A full user row. */
export type User = typeof users.$inferSelect;

/** Reads and writes users rows through one database. */
export class UserRepository {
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
