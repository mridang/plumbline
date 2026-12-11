/**
 * @packageDocumentation
 *
 * A Cloudflare Queue producer behind the core {@link Queue} interface. The
 * binding is passed in, so this file does not import `cloudflare:workers` and
 * the code that sends messages stays free of the platform's types.
 */

import type { Queue } from '@/lib/core';

/**
 * The part of a Cloudflare Queue binding a producer uses.
 *
 * @typeParam T - the message type the queue carries
 * @public
 */
export interface QueueBinding<T, Answer> {
  /**
   * Put a message on the queue.
   *
   * @param message - the message to send
   * @returns the platform's answer, which a producer does not need
   */
  send(message: T): Promise<Answer>;
}

/**
 * A producer over a Cloudflare Queue binding.
 *
 * @typeParam T - the message type the queue carries
 * @public
 */
export class CloudflareQueue<T, Answer = void> implements Queue<T> {
  /**
   * Make a producer over a queue binding.
   *
   * @param binding - the Cloudflare Queue binding
   */
  public constructor(private readonly binding: QueueBinding<T, Answer>) {}

  /**
   * Put a message on the queue. The promise rejects when the platform refuses
   * the message, so the caller can decide whether the work is lost.
   *
   * @param message - the message to hold until a consumer takes it
   * @returns when the queue has accepted the message
   */
  public async send(message: T): Promise<void> {
    await this.binding.send(message);
  }
}
