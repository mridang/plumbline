/**
 * @packageDocumentation
 *
 * The live dashboard's log of what happened to a person's sites
 * (`live_events`), replayed to a browser that reconnects.
 */

import { and, eq, lt } from 'drizzle-orm';

import { liveEvents } from '../schema';
import type { Database } from '@/lib/cloudflare';

/** How many events of one person are kept. */
export const KEEP_EVENTS = 200;

/** Reads and writes live rows through one database. */
export class LiveRepository {
  constructor(private readonly db: Database) {}

  /** Append an event to the person's log and return its position. */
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
    // Positions only grow, so everything older than the newest few is found by
    // its position: a range walk down the index, nothing counted or sorted.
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
