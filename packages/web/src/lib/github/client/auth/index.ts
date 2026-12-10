/**
 * @packageDocumentation
 *
 * Public surface of the GitHub OAuth client package: the
 * {@link GitHubOAuthClient} and its request/response models.
 */

export { GitHubOAuthClient } from './client';
export type { GitHubOAuthCredentials } from './client';
export type {
  ExchangeCodeRequest,
  TokenResponse,
  GitHubUserResponse,
} from './models';
export {
  ExchangeCodeRequestSchema,
  TokenResponseSchema,
  GitHubUserResponseSchema,
} from './models';
