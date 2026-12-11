/**
 * @packageDocumentation
 *
 * The JSON payload the client service worker receives.
 */

/**
 * JSON payload the client service worker receives.
 *
 * @public
 */
export interface PushPayload {
  /** The notification title. */
  readonly title: string;
  /** The notification text. */
  readonly body: string;
  /** The address of a picture to show. */
  readonly image?: string;
  /** Notifications with the same tag replace each other. */
  readonly tag?: string;
  /** The address to open when the notification is clicked. */
  readonly url?: string;
}
