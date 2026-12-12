/**
 * @packageDocumentation
 *
 * Identity: who is signed in, who may call, and what a person has connected.
 * Sign-in with Google or GitHub, sessions, the OAuth server of the MCP
 * endpoint, the guard of a request, the person's own `users` row, the
 * assistants they approved and the address to give one. It owns the `users`
 * table and Better Auth's tables, and imports no other module: the site's name
 * and address, whether GitHub is linked and what to do after a GitHub sign-in
 * come in through {@link IdentityDependencies}. The helpers that resolve the
 * signed-in user of a Server Component are in the shell, because they read the
 * request.
 *
 * @example
 * ```ts
 * const identity = new IdentityService({ db, config, origins, fetcher, githubLinks });
 * const user = await identity.currentUser(request.headers);
 * ```
 */

export { IdentityService } from './service';
export { Account } from './account';
export { SCOPE_READ, SCOPE_WRITE, MCP_PATH, McpScopes } from './scopes';
export { LegacyPaths } from './legacy-paths';
export { ConnectedAppAccess } from './connected-apps';
export { SameOriginPolicy } from './guards/same-origin';
export type { IdentityDependencies } from './service';
export type { UserResource } from './account';
export type { ConnectedApp } from './connected-apps';
export type { ConnectedApp as StoredConnectedApp } from './connections';
export type { GithubLinkLookup, Site } from './ports';
export type { User, UserRepository } from './repository';
