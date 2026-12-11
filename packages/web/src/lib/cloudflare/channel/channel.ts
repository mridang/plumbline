/**
 * @packageDocumentation
 *
 * A channel over Durable Objects: each message is routed to the object named
 * for it, and that object is told about the message. The message reaches only
 * the listeners that object holds, and a message nobody listens for is dropped.
 */

import type { Channel } from '@/lib/core';

/**
 * The part of a Durable Object namespace the channel uses: find an object by
 * name, then get its stub.
 *
 * @typeParam O - the stub type the namespace hands out
 * @public
 */
export interface NamespaceBinding<I, O> {
  /**
   * The identifier of the object with this name.
   *
   * @param name - the name of the object
   * @returns the identifier the namespace uses for it
   */
  idFromName(name: string): I;

  /**
   * The stub of an object.
   *
   * @param id - the identifier from {@link NamespaceBinding.idFromName}
   * @returns the stub to call
   */
  get(id: I): O;
}

/**
 * Sends each message to the Durable Object its name gives.
 *
 * @typeParam T - the message type
 * @typeParam I - the identifier type the namespace uses
 * @typeParam O - the stub type the namespace hands out
 * @public
 */
export class DurableObjectChannel<T, I, O> implements Channel<T> {
  /**
   * Make a channel.
   *
   * @param namespace - the namespace holding the objects
   * @param route - the name of the object a message is sent to
   * @param deliver - tells the object about the message
   */
  public constructor(
    private readonly namespace: NamespaceBinding<I, O>,
    private readonly route: (message: T) => string,
    private readonly deliver: (object: O, message: T) => Promise<void>,
  ) {}

  /**
   * Send the message to the object its name gives. A failure to reach the
   * object is thrown to the caller.
   *
   * @param message - the message to send
   * @returns when the object has been told
   */
  public async publish(message: T): Promise<void> {
    const object = this.namespace.get(
      this.namespace.idFromName(this.route(message)),
    );
    await this.deliver(object, message);
  }
}
