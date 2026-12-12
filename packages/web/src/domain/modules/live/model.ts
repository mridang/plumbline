/**
 * @packageDocumentation
 *
 * What the live dashboard's service is given and gives: the site a check is
 * about, the interface the checks report to, the hub it wakes, the message a
 * push carries, and how much of a person's log is kept.
 */

import type { Counts } from './ports';

/** How many events of one person are kept. */
export const KEEP_EVENTS = 200;

/** A site as the dashboard names it. */
export interface LiveSite {
  readonly host: string;
  readonly repo: string | null;
}

/** What the checks report to; the real one tells the dashboard and subscribers. */
export interface Live {
  /** A check of the site began. */
  started(userId: number, site: LiveSite, at: string): Promise<void>;
  /** A check ended: `after` is null when the site did not answer. */
  finished(
    userId: number,
    site: LiveSite,
    change: Readonly<{
      before: Counts | null;
      after: Counts | null;
      at: string;
      /** The check broke on our side: say nothing about the site and send no push. */
      failed?: boolean;
    }>,
  ): Promise<void>;
}

/** Wakes a person's hub after facts were recorded. */
export interface HubNotifier {
  /** Tell the person's hub that its log grew. */
  notify(userId: string): Promise<void>;
}

/** A notification: its title and its body. */
export interface Message {
  readonly title: string;
  readonly body: string;
}
