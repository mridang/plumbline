/**
 * @packageDocumentation
 *
 * GitHub's deliveries for the app, once their signature is checked. An
 * installation that was removed is forgotten; a change to an installation's
 * repositories or permissions, or a push to a Wrangler configuration, reads the
 * installation again so the deployed hosts stay right. A push of
 * `plumbline.yaml` to the default branch checks the live site again under the
 * new rules, and an issue a person closes, reopens or deletes is noted so the
 * app treats it accordingly (one closed while its problem is still there is
 * reopened, with a note). A successful deployment runs every check in the
 * scanner container, once per delivery (GitHub retries are recognised by their
 * id): on the repository's sites when it is the live site, and on the
 * deployment's own address when it is a preview. A scan takes longer than a
 * delivery may keep working, so the delivery only leaves a job with the scan
 * queue, which runs it in a scanner container of its own, many at once. A
 * repository whose checks a person turned off gets none of this: its
 * deliveries are acknowledged and dropped. Anything else is acknowledged and
 * ignored.
 */

import { sink } from '@/utils/log';
import type { Delivery, DeploymentDetector } from './sync/detector';
import type { SuiteService } from '@/domain/suite';
import type { DeliveryRepository } from './repositories/deliveries';
import type { ScanJob, ScanQueue, SuiteJob } from '@/domain/modules/queue';
import type { RepoSwitches } from './ports';
import type { GithubRepository } from './repositories/links';
import type { GithubApiClient } from './api-client';
import type { GithubSyncService } from './sync/sync';
import type { Origin } from '@/lib/core';

/** What GitHub's handlers are given for one delivery: its payload, its event and id, and the request. */
export interface GitHubWebhookCall<Payload> {
  /** The delivery's JSON body. */
  readonly payload: Payload;
  /** The event, from `x-github-event`; null when the delivery named none. */
  readonly event: string | null;
  /** The delivery's id, from `x-github-delivery`; the same for a retry. */
  readonly deliveryId: string | null;
  /** The request itself. */
  readonly request: Request;
}

/** The actions of each event after which the installation is read again. */
const REREADING_ACTIONS = new Map<string, readonly string[]>([
  [
    'repository',
    ['deleted', 'archived', 'unarchived', 'renamed', 'transferred'],
  ],
  ['installation', ['new_permissions_accepted', 'unsuspend', 'created']],
]);

/** What the delivery service asks of the suite. */
export type GithubSuite = Pick<
  SuiteService,
  'classifyDeployment' | 'handleIssueEvent' | 'loadConfig'
> & {
  /**
   * Leave a job with the scan queue.
   *
   * @param queue - the queue binding
   * @param job - the job
   * @returns whether a message was sent
   */
  enqueueScan(
    queue: ScanQueue | undefined,
    job: Readonly<ScanJob>,
  ): Promise<boolean>;
};

/** What the service is made of. */
export interface GithubDeliveryDependencies {
  readonly suite: () => GithubSuite;
  readonly queue: () => Parameters<GithubSuite['enqueueScan']>[0];
  readonly github: GithubRepository;
  readonly disabled: RepoSwitches;
  readonly deliveries: DeliveryRepository;
  readonly deployments: DeploymentDetector;
  readonly githubReader: GithubSyncService;
  readonly githubApi: GithubApiClient;
  readonly origins: Origin;
  readonly runInBackground: (work: Promise<unknown>) => void;
}

/** Acts on the deliveries GitHub sends for the app. */
export class GithubDeliveryService {
  readonly #deps: GithubDeliveryDependencies;

  /**
   * Make the service.
   *
   * @param deps - what it is made of
   */
  public constructor(deps: GithubDeliveryDependencies) {
    this.#deps = deps;
  }

  /**
   * The webhook secret of the app; none means webhooks are not set up here.
   *
   * @returns the secret
   */
  public get secret(): string | undefined {
    return this.#deps.githubApi.config?.webhookSecret;
  }

  /**
   * An installation: forgotten when it was removed, otherwise read again when it changed.
   *
   * @param call - what GitHub sent
   */
  public async installation(call: GitHubWebhookCall<Delivery>): Promise<void> {
    const installationId = call.payload.installation?.id;
    if (installationId === undefined) {
      return;
    }
    if (call.payload.action === 'deleted') {
      await this.#deps.github.removeInstallation(installationId);
      return;
    }
    await this.other(call);
  }

  /**
   * A successful deployment: check the sites it put live, or the preview.
   *
   * @param call - what GitHub sent
   */
  public async deploymentStatus({
    payload: delivery,
    ...context
  }: GitHubWebhookCall<Delivery>): Promise<void> {
    const installationId = delivery.installation?.id;
    if (installationId === undefined) {
      return;
    }
    const { deliveries, github, disabled, origins } = this.#deps;
    const deployed = this.#deps.suite().classifyDeployment(delivery);
    const owner = await github.ownerOfInstallation(installationId);
    const checkable =
      deployed !== null &&
      (deployed.environment === 'production' ||
        (deployed.url !== null && deployed.sha !== null));
    if (!deployed || !checkable || owner === undefined) {
      return;
    }
    if (await disabled.isRepoDisabled(deployed.repo)) {
      return;
    }
    if (
      context.deliveryId !== null &&
      !(await deliveries.claimDelivery(context.deliveryId))
    ) {
      return;
    }
    await this.#leaveJob({
      installationId,
      userId: owner,
      deployed,
      appUrl: origins.of(context.request),
    });
  }

  /**
   * An issue a person closed, reopened or deleted.
   *
   * @param call - what GitHub sent
   */
  public async issues({
    payload: delivery,
  }: GitHubWebhookCall<Delivery>): Promise<void> {
    const installationId = delivery.installation?.id;
    const { githubApi } = this.#deps;
    if (installationId === undefined || !githubApi.config) {
      return;
    }
    await this.#deps
      .suite()
      .handleIssueEvent(githubApi.config.slug, delivery, async () =>
        githubApi.installationClient(installationId),
      );
  }

  /**
   * Everything else that is about an installation: its repositories or
   * permissions changing, and a push of the Wrangler file or of `plumbline.yaml`.
   * The installation is read again when its repositories or what the app may do
   * changed, and new rules apply to the live site as soon as they are on the
   * default branch. A repository whose file turns checks off still reads the
   * push, to see whether the flag changed; one switched off by a person does not.
   *
   * @param call - what GitHub sent
   */
  public async other({
    payload: delivery,
    ...context
  }: GitHubWebhookCall<Delivery>): Promise<void> {
    const installationId = delivery.installation?.id;
    const { deployments, githubReader, github, disabled, githubApi, origins } =
      this.#deps;
    if (installationId === undefined || !githubApi.config) {
      return;
    }
    const owner = await github.ownerOfInstallation(installationId);
    if (owner === undefined) {
      return;
    }
    const rereadsOnAction =
      REREADING_ACTIONS.get(context.event ?? '')?.includes(
        delivery.action ?? '',
      ) ?? false;
    if (
      context.event === 'installation_repositories' ||
      rereadsOnAction ||
      (context.event === 'push' && deployments.touchesWrangler(delivery))
    ) {
      this.#deps.runInBackground(githubReader.syncAsApp(owner, installationId));
    }
    const repo = delivery.repository?.full_name;
    const pushesConfig =
      context.event === 'push' &&
      deployments.touchesConfig(delivery) &&
      deployments.isDefaultBranchPush(delivery);
    if (repo && pushesConfig && !(await disabled.isRepoSwitchedOff(repo))) {
      await this.#leaveJob({
        installationId,
        userId: owner,
        deployed: {
          environment: 'production',
          name: '',
          repo,
          sha: delivery.after ?? null,
          url: null,
        },
        force: true,
        appUrl: origins.of(context.request),
      });
    }
  }

  /**
   * Leaves a deployment's checks with the scan queue, which runs them (a newer
   * job for the same repository replaces one that has not started). A failure
   * is logged, never raised.
   *
   * @param job - what to check
   */
  async #leaveJob(job: SuiteJob): Promise<void> {
    try {
      await this.#deps.suite().enqueueScan(this.#deps.queue(), {
        kind: 'deployment',
        ...job,
      });
    } catch (error) {
      sink.error('suite job not kept', job.deployed.repo, error);
    }
  }
}
