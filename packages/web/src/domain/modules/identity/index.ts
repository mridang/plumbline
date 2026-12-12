/**
 * @packageDocumentation
 *
 * Identity: who people are and what they have connected. Sign-in with Google
 * or GitHub, the OAuth server of the MCP endpoint (Better Auth's instance),
 * the person's own `users` row, the assistants they approved, the address to
 * give one and which provider they signed in with. It owns the `users` table
 * and Better Auth's tables, and imports no other module: the site's name and
 * address, whether GitHub is linked and what to do after a GitHub sign-in come
 * in through {@link IdentityDependencies}. Who is calling a request, and
 * whether they may, is the guards module's job; it reads the session through
 * {@link IdentityService.session}. The helpers that resolve the signed-in user
 * of a Server Component are in the shell, because they read the request.
 *
 * Other code imports it only through this barrel and gets the instance from
 * `services()`.
 *
 * @example
 * ```ts
 * import { services } from '@/domain/services';
 *
 * const { identity } = services();
 * const answer = await identity.handle(request);
 * const url = identity.account.mcpUrl('https://plumbline.example');
 * ```
 */

export { IdentityService } from './service';
export type { IdentityDependencies, Account } from './service';
export {
  SCOPE_READ,
  SCOPE_WRITE,
  MCP_PATH,
  McpScopes,
  LegacyPaths,
  ConnectedAppAccess,
} from './model';
export type { ConnectedApp, UserResource } from './model';
export type { StoredConnectedApp, User, UserRepository } from './repository';
export type { AuthSession, GithubLinkLookup, Site } from './ports';
