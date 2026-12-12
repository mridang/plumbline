/**
 * @packageDocumentation
 *
 * GitHub's deliveries for the app, once their signature is checked. An
 * installation that was removed is forgotten; a change to an installation's
 * repositories or permissions, or a push to a Wrangler configuration, reads
 * the installation again so the deployed hosts stay right. A push of
 * `plumbline.yaml` to the default branch checks the live site again under the
 * new rules, and an issue a person closes, reopens or deletes is noted so the
 * app treats it accordingly. A successful deployment is left as a job with the
 * scan queue, once per delivery (GitHub retries are recognised by their id),
 * because a scan takes longer than a delivery may keep working. A repository
 * whose checks a person turned off gets none of this: its deliveries are
 * acknowledged and dropped. It owns `webhook_deliveries`, the ids of the
 * deliveries already handled, and imports no other module.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { webhooks } = services();
 * const secret = webhooks.secret;
 * await webhooks.deploymentStatus({ payload, event, deliveryId, request });
 * ```
 */

export { GithubDeliveryService } from './service';
export type { Delivery, GitHubWebhookCall } from './model';
export type {
  AppAccess,
  Deployment,
  DeploymentClassification,
  DeploymentJob,
  DeploymentJobs,
  InstallationLedger,
  InstallationReads,
  IssueEvents,
  PushReader,
  RepoSwitches,
} from './ports';
