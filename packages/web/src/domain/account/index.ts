/**
 * @packageDocumentation
 *
 * A person's account as the app shows it: the person, their connected
 * assistants and the address to give an assistant.
 */

export { AccountService } from './service';
export { accessLabel } from './connected-apps';
export type { ConnectedApp } from './connected-apps';
export type { ConnectedApp as StoredConnectedApp } from './repositories/connections';
