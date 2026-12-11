/**
 * @packageDocumentation
 *
 * The GitHub App's own authentication. A GitHub App signs a short JWT with its
 * private key, and {@link GitHubAppClient} uses that JWT to ask GitHub for an
 * installation access token, which then acts as the app on one installation. The
 * private key arrives as PKCS#1 PEM from GitHub; it is converted to PKCS#8 for
 * Web Crypto. The credentials come from {@link GitHubAppCredentials}, which the
 * app reads from its own settings.
 *
 * ```ts
 * import { GitHubAppClient } from '@/lib/github';
 *
 * const app = new GitHubAppClient({ appId, slug, privateKey });
 * const token = await app.installationToken(installationId);
 * if (token.ok) {
 *   // token.value.token is a bearer token for GitHubClient
 * }
 * ```
 */

export { GitHubAppClient } from './app';
export type { GitHubAppCredentials } from './app';
