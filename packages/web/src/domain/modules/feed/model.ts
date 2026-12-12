/**
 * @packageDocumentation
 *
 * What the live dashboard is told and how its connection is kept. The events
 * are the facts the server streams about a person's sites; the stream and its
 * environment are what the page needs to keep that connection open only while
 * the tab is showing. Everything here is free of server code, so the page in
 * the browser and the tests use the same types.
 */

/** How a site stands on the dashboard. */
export type SiteState =
  'running' | 'unchecked' | 'unreachable' | 'failing' | 'warning' | 'ok';

/** One site of the overview, as the stream updates it. */
export interface SiteStatus {
  readonly id: string;
  readonly host: string;
  readonly state: SiteState;
  readonly errors: number;
  readonly warnings: number;
  readonly hints: number;
  readonly checked_at: string | null;
  readonly deployed_at: string | null;
  readonly sha: string | null;
  readonly mine: boolean;
}

/** The sites of one repository, or the ones added by hand when `repo` is null. */
export interface RepoStatus {
  readonly repo: string | null;
  readonly sites: readonly SiteStatus[];
  readonly open_issues: number;
}

/** A check of a site began. */
export interface StartedEvent {
  readonly type: 'started';
  readonly host: string;
  readonly repo: string | null;
  readonly at: string;
}

/** A check of a site ended: with counts, or `reachable: false` when it did not answer. */
export interface FinishedEvent {
  readonly type: 'finished';
  readonly host: string;
  readonly repo: string | null;
  readonly reachable: boolean;
  readonly errors?: number;
  readonly warnings?: number;
  readonly hints?: number;
  readonly at: string;
}

/** Everything the stream carries. */
export type LiveEvent = StartedEvent | FinishedEvent;

/** How long a tab may stay hidden before its stream is closed, in milliseconds. */
export const HIDDEN_GRACE_MS = 30_000;

/** What the page does with its stream. */
export interface Stream {
  /** Open the stream; the page reads the overview again when it opens. */
  open(): void;
  /** Close the stream and let go of its connection. */
  close(): void;
}

/** What a timer started by the environment gives back. */
export type TimerHandle = number | ReturnType<typeof setTimeout>;

/** The parts of the browser and the clock the rules use. */
export interface Environment {
  /** Whether the tab is showing. */
  visible(): boolean;
  /** Call `handler` whenever the tab is shown or hidden; returns how to stop. */
  onVisibilityChange(handler: () => void): () => void;
  /** Call `handler` when the page is put away (a navigation, a closed tab). */
  onPageHide(handler: () => void): () => void;
  /** Call `handler` when the page is shown again, `persisted` if it came back from the back-forward cache. */
  onPageShow(handler: (persisted: boolean) => void): () => void;
  /** Call `handler` once after `ms` milliseconds; returns the handle that cancels it. */
  setTimeout(handler: () => void, ms: number): TimerHandle;
  /** Cancel a timer that has not fired. */
  clearTimeout(timer: TimerHandle): void;
}
