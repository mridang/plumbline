/**
 * GitHub's deliveries for the app: the signature of each is checked, and its
 * event picks the handler. What each delivery does is the `GithubDeliveryService`.
 *
 *   POST /webhooks/github → 202; 401 for a delivery that is not signed by
 *   GitHub, 400 for a body that is not JSON, 503 when the app is not set up.
 */

import { GitHubWebhook } from '@/lib/github';
import { services } from '@/domain/services';
import type { Delivery } from '@/domain/github';

/** GitHub's webhook for the app: the signature of every delivery is checked, then its event picks the handler. */
const githubWebhook = new GitHubWebhook<Delivery>({
  secret: () => services().github.webhookSecret,
})
  .on({
    event: 'installation',
    handle: async (call) => services().github.installation(call),
  })
  .on({
    event: 'deployment_status',
    handle: async (call) => services().github.deploymentStatus(call),
  })
  .on({
    event: 'issues',
    handle: async (call) => services().github.issues(call),
  })
  .on({ handle: async (call) => services().github.other(call) });

export const { POST } = githubWebhook.handlers();
