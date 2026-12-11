/**
 * @packageDocumentation
 *
 * What this app adds to the Worker in `src/worker.ts`, which is the same in
 * every app: handlers besides `fetch` (a cron trigger's `scheduled`), and the
 * Workflow or Durable Object classes the Worker must export by name. This app
 * has a cron trigger that queues the re-check of the sites found through
 * GitHub and re-reads stale installations (`domain/modules/queue/trigger.ts`),
 * and the consumer of the scan queue (`domain/modules/queue/scan-queue.ts`).
 */

import { createDatabase } from '@/domain/db';
import { services } from '@/domain/services';
import type { ScanMessage, ScannerNamespace } from '@/domain/modules/queue';

/** The Durable Object that streams a person's live updates (see `lib/cloudflare/user-hub.ts`). */
export { UserHub } from '@/domain/modules/live/hub/user-hub';

/** The Durable Object that runs the checks and asks a small probe container for the network (see `domain/suite/scanning/probe.ts`). */
export { ProbeScanner } from '@/domain/suite/scanning/probe';

/** The handlers this app adds to the Worker, besides `fetch`: each builds the services of its own invocation. */
export class WorkerExtras {
  /**
   * The cron trigger: it only queues work, so it returns at once.
   *
   * @param _controller - the trigger
   * @param env - the Worker's settings
   */
  public readonly scheduled: ExportedHandlerScheduledHandler<CloudflareEnv> =
    async (_controller, env) => {
      await services(createDatabase(env.DB), env).queue.trigger.scheduled(env);
    };

  /**
   * The scan queue's consumer, and the dead-letter queue's.
   *
   * @param batch - the messages
   * @param env - the Worker's settings
   */
  public readonly queue: ExportedHandlerQueueHandler<
    CloudflareEnv,
    ScanMessage
  > = async (batch, env) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the binding is typed as a generic Durable Object namespace, and ScannerNamespace is the narrow view of it that the server side uses
    const namespace = env.PROBE as unknown as ScannerNamespace | undefined;
    await services(createDatabase(env.DB), env).queue.scans.handle(
      batch,
      namespace,
    );
  };
}

const extras = new WorkerExtras();

/** The handlers this app adds to the Worker, besides `fetch`. */
const extraHandlers: Partial<ExportedHandler<CloudflareEnv>> = {
  scheduled: extras.scheduled,
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the consumer handles the scan queue's message type, while the handler type is generic over the message of any queue
  queue: extras.queue as ExportedHandlerQueueHandler<CloudflareEnv>,
};

export default extraHandlers;
