/**
 * @packageDocumentation
 *
 * The live dashboard's log of what happened to a person's sites
 * (`live_events`), replayed to a browser that reconnects.
 */

import { and, eq, lt } from 'drizzle-orm';

import { liveEvents } from './schema';
import { KEEP_EVENTS } from './model';
import type { Database } from '@/lib/cloudflare';

/** Reads and writes the `live_events` rows through one database. */
export class LiveRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the log is kept in
   */
  constructor(private readonly db: Database) {}

  /**
   * Append an event to the person's log and drop what is older than the newest
   * few.
   *
   * @param userId - the person whose sites the event is about
   * @param payload - the event, stored as JSON
   * @param at - when it happened
   * @returns the event's position in the log
   */
  async appendEvent(
    userId: number,
    payload: unknown,
    at = new Date().toISOString(),
  ): Promise<number> {
    const [row] = await this.db
      .insert(liveEvents)
      .values({
        user_id: userId,
        payload: JSON.stringify(payload),
        created_at: at,
      })
      .returning({ id: liveEvents.id });
    const id = row?.id ?? 0;
    await this.db
      .delete(liveEvents)
      .where(
        and(
          eq(liveEvents.user_id, userId),
          lt(liveEvents.id, id - KEEP_EVENTS),
        ),
      );
    return id;
  }
}
