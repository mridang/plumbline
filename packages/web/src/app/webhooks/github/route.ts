/**
 * GitHub's deliveries for the app: the signature of each is checked, and its
 * event picks the handler. What each delivery does is the `GithubDeliveryService`.
 *
 *   POST /webhooks/github → 202; 401 for a delivery that is not signed by
 *   GitHub, 400 for a body that is not JSON, 503 when the app is not set up.
 */

import { z } from 'zod';

import { GitHubProvider, Webhook } from '@/lib/webhooks';
import { services } from '@/domain/services';
import type { Delivery, GitHubWebhookCall } from '@/domain/modules/webhooks';
import type { WebhookCaller } from '@/lib/webhooks';

/**
 * What a handler is given for a delivery, in the shape the GitHub service takes.
 *
 * @param payload - the delivery's JSON body
 * @param caller - the event and id the delivery named
 * @param request - the request
 * @returns the call
 */
function callOf(
  payload: Delivery,
  caller: WebhookCaller,
  request: Request,
): GitHubWebhookCall<Delivery> {
  return {
    payload,
    event: caller.event,
    deliveryId: caller.deliveryId,
    request,
  };
}

/**
 * The payload of a GitHub delivery. Each handler reads the fields it uses, so the
 * schema accepts any JSON, as the handlers always have.
 */
const DeliveryPayload = z.custom<Delivery>();

/** GitHub's webhook for the app: the signature of every delivery is checked, then its event picks the handler. */
const githubWebhook = new Webhook({
  auth: new GitHubProvider(() => services().webhooks.secret, {
    installation: DeliveryPayload,
    deployment_status: DeliveryPayload,
    issues: DeliveryPayload,
  }),
})
  .on('installation', {
    handle: async ({ input, caller, request }) =>
      services().webhooks.installation(callOf(input, caller, request)),
  })
  .on('deployment_status', {
    handle: async ({ input, caller, request }) =>
      services().webhooks.deploymentStatus(callOf(input, caller, request)),
  })
  .on('issues', {
    handle: async ({ input, caller, request }) =>
      services().webhooks.issues(callOf(input, caller, request)),
  })
  .otherwise(DeliveryPayload, {
    handle: async ({ input, caller, request }) =>
      services().webhooks.other(callOf(input, caller, request)),
  });

export const { POST } = githubWebhook.handlers();
