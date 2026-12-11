/**
 * @packageDocumentation
 *
 * Server-side client for acting as a GitHub App, built on {@link JsonClient}:
 * the address to install the app, the app's own signed token, and the
 * short-lived token of one installation. It runs on the Worker, so the private
 * key never reaches a browser.
 *
 * {@link GitHubAppClient.installationToken} returns a {@link Result} and never
 * throws for an HTTP or decode error; turning a failure into an exception is
 * the domain's job.
 */

import { SignJWT, importPKCS8 } from 'jose';

import { JsonClient } from '../transport/json';
import { InstallationTokenResponseSchema } from './models';
import { toPkcs8 } from './pkcs8';
import type { InstallationTokenResponse } from './models';
import type { Result } from '../transport/result';

/** How long the app's signed token lives; GitHub allows ten minutes at most. */
const JWT_LIFETIME_SECONDS = 540;

/** What acting as the app needs. */
export interface GitHubAppCredentials {
  /** The app's id, the issuer of its signed token. */
  readonly appId: string;
  /** The app's slug, which names its install page. */
  readonly slug: string;
  /** The app's private key, as GitHub hands it out. */
  readonly privateKey: string;
}

/**
 * Server-side client for one GitHub App. Build it with the app's credentials
 * (and, in tests, an injected `fetcher`).
 */
export class GitHubAppClient {
  /** What the app is registered with. */
  readonly #credentials: GitHubAppCredentials;
  /** The client for GitHub's REST address. */
  readonly #http: JsonClient;

  /**
   * Make a client for one app.
   *
   * @param credentials - the app's id, slug and private key
   * @param fetcher - the `fetch` to use; resolved lazily, so a test that swaps the global one takes effect
   */
  constructor(credentials: GitHubAppCredentials, fetcher?: typeof fetch) {
    this.#credentials = credentials;
    this.#http = new JsonClient(
      'https://api.github.com',
      fetcher ?? (async (input, init) => fetch(input, init)),
    );
  }

  /**
   * The address where a person installs the app.
   *
   * @param state - comes back with the person
   * @returns the address
   */
  installUrl(state: string): string {
    const url = new URL(
      `https://github.com/apps/${encodeURIComponent(this.#credentials.slug)}/installations/new`,
    );
    url.searchParams.set('state', state);
    return url.toString();
  }

  /**
   * The app's own signed token, which only asks for installation tokens.
   *
   * @param nowSeconds - the time to sign it at, in Unix seconds
   * @returns the token
   */
  async appJwt(nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
    const key = await importPKCS8(
      toPkcs8(this.#credentials.privateKey),
      'RS256',
    );
    return (
      new SignJWT({})
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer(this.#credentials.appId)
        // A minute back covers a clock that runs ahead of GitHub's.
        .setIssuedAt(nowSeconds - 60)
        .setExpirationTime(nowSeconds + JWT_LIFETIME_SECONDS)
        .sign(key)
    );
  }

  /**
   * The short-lived token an installation acts with.
   *
   * @param installationId - the installation
   * @returns the token, or why not
   */
  async installationToken(
    installationId: number,
  ): Promise<Result<InstallationTokenResponse>> {
    return this.#http.request(
      {
        path: `/app/installations/${installationId}/access_tokens`,
        init: {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${await this.appJwt()}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'plumbline',
          },
        },
      },
      InstallationTokenResponseSchema,
    );
  }
}
