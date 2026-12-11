/**
 * @packageDocumentation
 *
 * Who is signed in and who may call: sign-in, sessions, the OAuth server of the MCP
 * endpoint and the guard of a request. The helpers that resolve the signed-in user
 * of a Server Component are in `@/domain/session`, because they read the request.
 */

export { AuthService } from './service';
export { MCP_RESOURCE } from './better-auth';
export { legacyPreflight } from './legacy-paths';
export type { AuthDependencies } from './service';
export { SameOriginPolicy } from './guards/same-origin';
export type { User, UserRepository } from './repository';
