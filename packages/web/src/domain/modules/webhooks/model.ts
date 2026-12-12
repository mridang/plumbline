/**
 * @packageDocumentation
 *
 * What a webhook delivery from GitHub is made of once its signature has been
 * checked: the call a handler receives (payload, event, delivery id and the
 * request), the parts of the payload the app reads, and which actions of which
 * events make the app read an installation again, which is a fact about
 * GitHub's events and not a decision of a handler.
 */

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

/** The parts of a webhook delivery the app reads. */
export interface Delivery {
  /** What happened, as GitHub names the action of the event. */
  readonly action?: string;
  /** The installation the delivery is about. */
  readonly installation?: { readonly id?: number };
  /** The branch a push went to, as `refs/heads/main`. */
  readonly ref?: string;
  /** The commit a push left the branch at. */
  readonly after?: string;
  /** The issue an `issues` delivery is about. */
  readonly issue?: { readonly number?: number };
  /** Who did it. */
  readonly sender?: { readonly login?: string };
  /** The files a push added, changed and removed. */
  readonly commits?: readonly {
    readonly added?: readonly string[];
    readonly modified?: readonly string[];
    readonly removed?: readonly string[];
  }[];
  /** The state of a deployment, for a `deployment_status` delivery. */
  readonly deployment_status?: {
    readonly state?: string;
    readonly environment?: string;
    readonly environment_url?: string;
  };
  /** The deployment a `deployment_status` delivery is about. */
  readonly deployment?: {
    readonly sha?: string;
    readonly ref?: string;
    readonly environment?: string;
    readonly transient_environment?: boolean;
  };
  /** The repository the delivery is about. */
  readonly repository?: {
    readonly full_name?: string;
    readonly default_branch?: string;
  };
}

/** The actions of each event after which the installation is read again. */
export const REREADING_ACTIONS = new Map<string, readonly string[]>([
  [
    'repository',
    ['deleted', 'archived', 'unarchived', 'renamed', 'transferred'],
  ],
  ['installation', ['new_permissions_accepted', 'unsuspend', 'created']],
]);
