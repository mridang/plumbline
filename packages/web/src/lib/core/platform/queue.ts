/**
 * @packageDocumentation
 *
 * Work that must be done later and must not be lost, handed to a platform queue.
 */

/**
 * A queue that holds messages until a consumer takes them.
 *
 * @typeParam T - the message type
 * @public
 */
export interface Queue<T> {
  /**
   * Put a message on the queue.
   *
   * @param message - the message to hold until it is consumed
   * @returns when the queue has accepted the message
   */
  send(message: T): Promise<void>;
}
