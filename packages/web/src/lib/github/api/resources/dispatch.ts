/**
 * @packageDocumentation
 *
 * `repository_dispatch`: an event that starts the workflows of a repository
 * which listen for its type.
 */

import type { Calls } from './calls';

/**
 * Sends a `repository_dispatch` event, which starts the repository's
 * workflows that listen for `eventType`. GitHub answers 204 with no body.
 * It needs the app's Contents permission to be read and write.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param eventType - the event type workflows listen for
 * @param clientPayload - what the workflows are told
 */
export async function dispatchEvent(
  api: Calls,
  fullName: string,
  eventType: string,
  clientPayload: Readonly<Record<string, unknown>>,
): Promise<void> {
  await api.dispatch(`/repos/${fullName}/dispatches`, {
    event_type: eventType,
    client_payload: clientPayload,
  });
}
