/**
 * @packageDocumentation
 *
 * How the dashboard in the browser follows the live stream: which frames are
 * events and what each does to the overview, and when the stream is kept open.
 * The browser and the clock are passed in, so the rules can be tested without
 * either.
 */

import { HIDDEN_GRACE_MS } from './model';
import type {
  Environment,
  FinishedEvent,
  LiveEvent,
  RepoStatus,
  SiteState,
  SiteStatus,
  Stream,
  TimerHandle,
} from './model';

/**
 * Whether a parsed frame is an event: of a known type, with the site and the
 * time.
 *
 * @param value - the parsed frame data
 * @returns whether it is one
 */
function isLiveEvent(value: unknown): value is LiveEvent {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const knownType =
    'type' in value && (value.type === 'started' || value.type === 'finished');
  const hasHost = 'host' in value && typeof value.host === 'string';
  const hasTime = 'at' in value && typeof value.at === 'string';
  return knownType && hasHost && hasTime;
}

/** Reads the live events and applies them to the overview the page shows. */
export class LiveEvents {
  /**
   * The event in a frame's data.
   *
   * @param data - the frame's data text
   * @returns the event, or null for anything that is not one
   */
  public parseEvent(data: string): LiveEvent | null {
    try {
      const value: unknown = JSON.parse(data);
      return isLiveEvent(value) ? value : null;
    } catch {
      return null;
    }
  }

  /**
   * The state a finished check leaves a site in.
   *
   * @param event - the finished check
   * @returns unreachable, failing, warning or ok
   */
  public stateAfter(event: Readonly<FinishedEvent>): SiteState {
    if (!event.reachable) {
      return 'unreachable';
    }
    if ((event.errors ?? 0) > 0) {
      return 'failing';
    }
    return (event.warnings ?? 0) > 0 ? 'warning' : 'ok';
  }

  /**
   * The overview after `event`: only the site it names changes.
   *
   * @param repos - the overview before the event
   * @param event - what happened
   * @returns the overview after it
   */
  public applyEvent(
    repos: readonly RepoStatus[],
    event: Readonly<LiveEvent>,
  ): RepoStatus[] {
    const update = (site: SiteStatus): SiteStatus =>
      event.type === 'started'
        ? { ...site, state: 'running' }
        : {
            ...site,
            state: this.stateAfter(event),
            errors: event.reachable ? (event.errors ?? 0) : site.errors,
            warnings: event.reachable ? (event.warnings ?? 0) : site.warnings,
            hints: event.reachable ? (event.hints ?? 0) : site.hints,
            checked_at: event.at,
          };
    return repos.map((repo) =>
      repo.repo === event.repo
        ? {
            ...repo,
            sites: repo.sites.map((site) =>
              site.host === event.host ? update(site) : site,
            ),
          }
        : repo,
    );
  }

  /**
   * How many sites are in each state, for the summary line.
   *
   * @param repos - the overview
   * @returns a count for every state
   */
  public tally(repos: readonly RepoStatus[]): Record<SiteState, number> {
    const states = repos.flatMap((repo) =>
      repo.sites.map((site) => site.state),
    );
    const inState = (state: SiteState): number =>
      states.filter((found) => found === state).length;
    return {
      running: inState('running'),
      unchecked: inState('unchecked'),
      unreachable: inState('unreachable'),
      failing: inState('failing'),
      warning: inState('warning'),
      ok: inState('ok'),
    };
  }
}

/** The open stream and the pending grace timer of one page, changed by its visibility events. */
class StreamKeeper {
  readonly #stream: Stream;
  readonly #environment: Environment;
  readonly #graceMs: number;
  #isOpen = false;
  #timer: TimerHandle | null = null;

  /**
   * Make the keeper.
   *
   * @param stream - what the page does with its stream
   * @param environment - the browser and the clock
   * @param graceMs - how long a hidden tab keeps its stream
   */
  public constructor(
    stream: Stream,
    environment: Environment,
    graceMs: number,
  ) {
    this.#stream = stream;
    this.#environment = environment;
    this.#graceMs = graceMs;
  }

  /** Open the stream unless it is open. */
  public open(): void {
    if (!this.#isOpen) {
      this.#isOpen = true;
      this.#stream.open();
    }
  }

  /** Close the stream if it is open. */
  public close(): void {
    if (this.#isOpen) {
      this.#isOpen = false;
      this.#stream.close();
    }
  }

  /** Forget the pending grace timer, if there is one. */
  public cancelGrace(): void {
    if (this.#timer !== null) {
      this.#environment.clearTimeout(this.#timer);
      this.#timer = null;
    }
  }

  /** React to the tab being shown or hidden. */
  public changed(): void {
    this.cancelGrace();
    if (this.#environment.visible()) {
      this.open();
      return;
    }
    if (this.#isOpen) {
      this.#timer = this.#environment.setTimeout(() => {
        this.#timer = null;
        this.close();
      }, this.#graceMs);
    }
  }
}

/** Keeps the live stream open while the page is shown. */
export class StreamConnection {
  /**
   * Keep `stream` open while the tab is showing (and for a short while after it
   * is hidden), closed otherwise. Opens it now when the tab is showing.
   *
   * @param stream - what the page does with its stream
   * @param environment - the browser and the clock
   * @param graceMs - how long a hidden tab keeps its stream
   * @returns how to stop, which also closes the stream
   */
  public keepStreamWhileVisible(
    stream: Stream,
    environment: Environment,
    graceMs: number = HIDDEN_GRACE_MS,
  ): () => void {
    const keeper = new StreamKeeper(stream, environment, graceMs);
    const stops = [
      environment.onVisibilityChange(() => keeper.changed()),
      environment.onPageHide(() => {
        keeper.cancelGrace();
        keeper.close();
      }),
      environment.onPageShow((persisted) => {
        if (persisted) {
          keeper.changed();
        }
      }),
    ];
    if (environment.visible()) {
      keeper.open();
    }
    return () => {
      keeper.cancelGrace();
      // eslint-disable-next-line functional/no-loop-statements -- calls each stop function for its effect, in order
      for (const stop of stops) {
        stop();
      }
      keeper.close();
    };
  }

  /**
   * The real browser and clock.
   *
   * @returns an environment over `document` and the global timers
   */
  public browserEnvironment(): Environment {
    const listen = (
      target: EventTarget,
      name: string,
      handler: (event: Event) => void,
    ): (() => void) => {
      target.addEventListener(name, handler);
      return () => target.removeEventListener(name, handler);
    };
    return {
      visible: () => document.visibilityState === 'visible',
      onVisibilityChange: (handler) =>
        listen(document, 'visibilitychange', handler),
      onPageHide: (handler) => listen(globalThis, 'pagehide', handler),
      onPageShow: (handler) =>
        listen(globalThis, 'pageshow', (event) => {
          if (event instanceof PageTransitionEvent) {
            handler(event.persisted);
          }
        }),
      setTimeout: (handler, ms) => setTimeout(handler, ms),
      clearTimeout: (timer) => {
        clearTimeout(timer);
      },
    };
  }
}
