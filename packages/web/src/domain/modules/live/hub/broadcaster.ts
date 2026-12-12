/**
 * @packageDocumentation
 *
 * Tells a person's hub that its fact log grew, so the hub can stream the new
 * facts to the browsers watching it.
 */

import { errorMessage, logWarn } from '@/utils/log';
import type { Channel } from '@/lib/core';
import type { UserHub } from './user-hub';

/** The Durable Object namespace holding one hub per person. */
export type HubNamespace = DurableObjectNamespace<UserHub>;

/** Wakes a person's hub after facts were recorded. The message is the person's id. */
export class Broadcaster {
  /**
   * Make a broadcaster.
   *
   * @param channel - the channel that reaches each person's hub
   */
  constructor(private readonly channel: Channel<string>) {}

  /**
   * Wake the person's hub. The facts are already recorded when this runs,
   * so a hub that cannot be reached is logged and never fails the caller.
   *
   * @param userId - The person whose log grew.
   */
  async notify(userId: string): Promise<void> {
    try {
      await this.channel.publish(userId);
    } catch (error) {
      logWarn({
        event: 'broadcast.failed',
        user_id: userId,
        error: errorMessage(error),
      });
    }
  }
}
