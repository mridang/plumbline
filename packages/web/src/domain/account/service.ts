/**
 * @packageDocumentation
 *
 * What the app shows and does about a person's account: the person and their
 * connected assistants as the REST API shows them, the address to give an
 * assistant, and what is tidied up when the account is deleted (after the
 * shared route, `app/api/users/self/route.ts`, has removed every row kept
 * about them; plumbline keeps nothing anywhere else).
 */

import { AccountRepository } from './repositories/data';
import { AccountStateRepository } from './repositories/state';
import { ConnectionRepository } from './repositories/connections';
import type { ConnectedApp as StoredConnectedApp } from './repositories/connections';
import type { ConnectedApp } from './connected-apps';
import type { Database } from '@/domain/db';
import type { GithubService } from '@/domain/modules/github';
import type { User } from '@/domain/auth';

/** A person as the API shows them. */
export interface UserResource {
  readonly email: string;
  readonly name?: string;
  readonly picture?: string;
  readonly created_at: string;
}

/** Presents a person and their connected apps, and tidies up after the account. */
export class AccountService {
  /** Erases the rows kept about a person. */
  public readonly data: AccountRepository;
  /** What is connected to a person's account. */
  public readonly state: AccountStateRepository;
  /** The assistants a person has approved. */
  public readonly connections: ConnectionRepository;

  /**
   * Make the service.
   *
   * @param db - the database
   * @param github - the GitHub service, whose rows the connection state reads
   */
  public constructor(db: Database, github: GithubService) {
    this.data = new AccountRepository(db);
    this.state = new AccountStateRepository(db, github.links);
    this.connections = new ConnectionRepository(db);
  }

  /**
   * Tidy up after a person's account was deleted: nothing to do here.
   *
   * @param _user - the person whose account was deleted
   */
  public afterDeleted(_user: Readonly<User>): void {
    //
  }

  /**
   * The resource for a user row.
   *
   * @param user - the row
   * @returns the resource
   */
  public userResource(user: Readonly<User>): UserResource {
    return {
      email: user.email,
      ...(user.name ? { name: user.name } : {}),
      ...(user.picture ? { picture: user.picture } : {}),
      created_at: user.created_at,
    };
  }

  /**
   * The REST resource for a stored connected app.
   *
   * @param app - the stored app
   * @returns the resource
   */
  public connectedAppResource(app: Readonly<StoredConnectedApp>): ConnectedApp {
    return {
      id: app.id,
      name: app.name,
      scopes: app.scopes,
      installs: 1,
      ...(app.uri ? { uri: app.uri, domain: new URL(app.uri).hostname } : {}),
      ...(app.logo ? { logo_uri: app.logo } : {}),
      ...(app.connectedAt
        ? { connected_at: app.connectedAt.toISOString() }
        : {}),
    };
  }

  /**
   * The address to give an assistant, for a site at `origin`.
   *
   * @param origin - the site's origin
   * @returns the MCP address
   */
  public mcpUrl(origin: string): string {
    return origin.endsWith('/')
      ? this.mcpUrl(origin.slice(0, -1))
      : `${origin}/mcp`;
  }
}
