/**
 * @packageDocumentation
 *
 * How a connected assistant's access is worded, and the shape the REST API
 * returns for one. Browser-bundled (a client component reads `accessLabel`), so
 * it stays a plain module; the server side is `ConnectedAppPresenter`.
 */

import { SCOPE_WRITE } from './scopes';

/** A connected app as the REST API returns it. */
export interface ConnectedApp {
  readonly id: string;
  readonly name: string;
  readonly scopes: readonly string[];
  readonly installs: number;
  readonly domain?: string;
  readonly last_used_at?: string;
  readonly uri?: string;
  readonly logo_uri?: string;
  readonly connected_at?: string;
}

/** Words the access a connected app has. */
export class ConnectedAppAccess {
  /**
   * How much an app may do, in a few words.
   *
   * @param scopes - what it was granted
   * @param installs - how many separate installs there are
   * @returns the label
   */
  public accessLabel(scopes: readonly string[], installs = 1): string {
    const access = scopes.includes(SCOPE_WRITE) ? 'Can edit' : 'Read only';
    return installs > 1 ? `${access} (${installs} installs)` : access;
  }
}
