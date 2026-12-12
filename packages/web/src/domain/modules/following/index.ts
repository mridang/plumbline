/**
 * @packageDocumentation
 *
 * Looking after the GitHub issues the app opened when people or settings
 * change them. When a person closes an issue whose problem is still there it
 * is reopened with a note, until it has been reopened too often and is left
 * closed; one they reopen is noted as open; one they delete is forgotten. And
 * when a repository's checks are turned off, every open issue of it is closed
 * with the reason. It owns no table and imports no other module: the stored
 * issues, the publisher and GitHub come in through ports.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { following } = services();
 * await following.events.handleIssueEvent(slug, delivery, makeApi);
 * await following.disabledCloser.closeIssuesOfDisabled('acme/site');
 * ```
 */

export { FollowingService } from './service';
export type { CloseDeps, IssueDelivery } from './model';
export type { GithubAccess, IssuePublisher, IssueStore } from './ports';
