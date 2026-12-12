/**
 * @packageDocumentation
 *
 * What scan ids need from outside: the secret they are signed with, which
 * `src/domain/services.ts` reads from the app's settings.
 */

/** The app's `SCAN_SECRET`; none means scans are not set up on this server. */
export type ScanSecret = string | undefined;
