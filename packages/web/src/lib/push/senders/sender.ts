/**
 * @packageDocumentation
 *
 * Sending one Web Push notification to one subscription, as an interface and the options of the standard sender.
 */

import type { PayloadEncryptor } from '../encryptors/encryptor';
import type { DeliveryResult } from '../messages/delivery';
import type { PushPayload } from '../messages/payload';
import type { VapidSigner } from '../signers/signer';
import type { PushSubscriptionRecord } from '../subscriptions/record';
import type { PushTransport } from '../transports/transport';

/**
 * Sends one push to one subscription.
 *
 * @public
 */
export interface PushSender {
  /**
   * Encrypt, sign and POST one notification; classify the response.
   *
   * @param subscription - the browser's push subscription
   * @param payload - what to send
   * @returns the status and whether the subscription is gone
   */
  send(
    subscription: PushSubscriptionRecord,
    payload: PushPayload,
  ): Promise<DeliveryResult>;
}

/**
 * What a `WebPushSender` is made of.
 *
 * @public
 */
export interface WebPushSenderOptions {
  /** Signs the `Authorization` header. */
  readonly signer: VapidSigner;
  /** Encrypts the message for the browser. */
  readonly encryptor: PayloadEncryptor;
  /** Sends the request. */
  readonly transport: PushTransport;

  /**
   * How long the push service may queue the message for an offline device. One
   * hour by default, sensible for a timely update, since the next one
   * supersedes a stale undelivered one anyway.
   */
  readonly ttlSeconds?: number;
}
