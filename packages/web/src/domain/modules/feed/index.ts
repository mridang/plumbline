/**
 * @packageDocumentation
 *
 * The browser side of the live dashboard: reading the facts the server streams
 * about a person's sites and applying them to the overview, and keeping the
 * stream open only while the tab is showing (a tab nobody looks at holds a
 * connection in the person's hub for nothing). Everything here is free of
 * server code and of the database, so the page and the tests use the same
 * rules. The module owns no tables and needs nothing from other modules.
 *
 * @example
 * ```ts
 * import { LiveEvents, StreamConnection } from '@/domain/modules/feed';
 *
 * const events = new LiveEvents();
 * const connection = new StreamConnection();
 * const stop = connection.keepStreamWhileVisible(
 *   { open: openStream, close: closeStream },
 *   connection.browserEnvironment(),
 * );
 * const event = events.parseEvent(frame.data);
 * ```
 */

export { LiveEvents, StreamConnection } from './service';
export type {
  Environment,
  FinishedEvent,
  LiveEvent,
  RepoStatus,
  SiteState,
  SiteStatus,
  StartedEvent,
  Stream,
} from './model';
