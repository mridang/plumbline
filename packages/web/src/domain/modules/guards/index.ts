/**
 * @packageDocumentation
 *
 * Who is calling, and whether they may. It finds the person behind a request's
 * session cookie, guards the REST API (the caller must be signed in, and a
 * request that changes anything must come from our own pages) and guards the
 * routes that change something outside the API, answering a refusal as a
 * problem response. It owns no table and imports no other module: the session
 * store of the sign-in system and the app's users come in through ports.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { guards } = services();
 * const uid = await guards.api.liveUid(request);
 * const caller = await guards.request.requireSignedIn(request);
 * ```
 */

export { GuardsService } from './service';
export { SameOriginPolicy } from './model';
export type { Auth, Caller, Signed, User } from './model';
export type { AuthSession, AuthSessions, UserLookup } from './ports';
