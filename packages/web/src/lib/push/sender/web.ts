/**
 * @packageDocumentation
 *
 * One Web Push delivery as a constructed handle: `send` encrypts the payload, signs the VAPID token, POSTs to the subscription endpoint and classifies the response. No storage: the list, prune and mark orchestration is the service's job.
 */

import { buffers } from '@/utils/buffers';
import type { DeliveryResult } from '../message/delivery';
import type { PushPayload } from '../message/payload';
import type { PushSubscriptionRecord } from '../subscription/record';
import type { PushSender, WebPushSenderOptions } from './sender';

/**
 * Sends Web Push notifications for a fixed VAPID identity.
 *
 * @public
 */
export class WebPushSender implements PushSender {
  /**
   * Make a sender.
   *
   * @param options - the signer, encryptor and transport it sends with
   */
  public constructor(private readonly options: WebPushSenderOptions) {}

  /**
   * Encrypt, sign and POST one notification; classify the response.
   *
   * @param subscription - the browser's push subscription
   * @param payload - what to send
   * @returns the status and whether the subscription is gone
   */
  public async send(
    subscription: PushSubscriptionRecord,
    payload: PushPayload,
  ): Promise<DeliveryResult> {
    const endpoint = subscription.endpoint;
    const encrypted = await this.options.encryptor.encrypt({
      plaintext: new TextEncoder().encode(JSON.stringify(payload)),
      subscriberPublicKey: subscription.p256dh,
      subscriberAuth: subscription.auth,
    });
    const authorization = await this.options.signer.authorize(
      new URL(endpoint).origin,
    );
    const response = await this.options.transport.post(
      endpoint,
      {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(this.options.ttlSeconds ?? 3600),
        Urgency: 'normal',
      },
      buffers.source(encrypted.body),
    );
    return {
      endpoint,
      status: response.status,
      gone: response.status === 404 || response.status === 410,
    };
  }
}
