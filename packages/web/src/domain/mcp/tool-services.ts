/**
 * @packageDocumentation
 *
 * The outside things this app's tools reach for.
 *
 * They sit behind one interface so that a tool can be tested with its own
 * services instead of a Cloudflare environment, and so that building the graph
 * is something a tool asks for rather than something done for every call: a
 * tool that answers from the check catalogue alone never touches it.
 */

import type { Services } from '@/domain/services';

/** What this app's tools reach for. */
export interface ToolServices {
  /**
   * The app's services, handed over when a tool asks for them. A call that
   * needs nothing stored never pays for them.
   */
  readonly graph: () => Services;
}
