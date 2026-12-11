/**
 * @packageDocumentation
 *
 * Messages sent to whoever is listening right now. Unlike a queue, a message
 * that nobody is listening for is dropped.
 */

/**
 * A channel that fans messages out to the live listeners.
 *
 * @typeParam T - the message type
 * @public
 */
export interface Channel<T> {
  /**
   * Send a message to every listener that is connected now.
   *
   * @param message - the message to send
   * @returns when the message has been handed to the listeners
   */
  publish(message: T): Promise<void>;
}
