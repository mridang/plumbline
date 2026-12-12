/**
 * @packageDocumentation
 *
 * Every table of the app, in one place, for what needs all of them: the Drizzle
 * client, and the few queries that join across areas. Each area owns its own
 * tables in its `schema.ts`; this file only re-exports them. The hand-written
 * SQL migrations in `/migrations` remain authoritative and each area's file
 * mirrors their result so Drizzle can type the queries.
 */

export {
  account,
  jwks,
  oauthAccessToken,
  oauthClient,
  oauthClientAssertion,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  oauthResource,
  session,
  user,
  users,
  verification,
} from '../modules/identity/schema';
export { domains } from '../modules/domains/schema';
export {
  githubInstallations,
  githubLinks,
  githubRepos,
} from '../modules/github/schema';
export { webhookDeliveries } from '../modules/webhooks/schema';
export { liveEvents } from '../modules/live/schema';
export {
  configDisabledRepos,
  deployUrlGaps,
  disabledRepos,
} from '../modules/repositories/schema';
export { userRepositories } from '../modules/access/schema';
export { pushSubscriptions } from '../modules/push/schema';
export { reports, suiteRuns } from '../modules/reports/schema';
export { previewReports } from '../modules/previews/schema';
export { pendingScans } from '../modules/queue/schema';
export {
  suiteCheckIssues,
  suiteIssueHistory,
  suiteIssues,
} from '../modules/issues/schema';
