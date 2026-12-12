import { describe, expect, it } from '@jest/globals';
import { HIDDEN_GRACE_MS } from '@/domain/modules/feed/model';
import { LiveEvents, StreamConnection } from '@/domain/modules/feed/service';
import type { RepoStatus } from '@/domain/workflows';
import type { Environment, TimerHandle } from '@/domain/modules/feed/model';

const liveEvents = new LiveEvents();

const site = (host: string, state: RepoStatus['sites'][number]['state']) => ({
  id: host,
  host,
  state,
  errors: 0,
  warnings: 0,
  hints: 0,
  checked_at: null,
  deployed_at: null,
  sha: null,
  mine: true,
});

const repos: RepoStatus[] = [
  {
    repo: 'acme/site',
    sites: [site('a.test', 'ok'), site('b.test', 'ok')],
    open_issues: 0,
  },
  { repo: null, sites: [site('a.test', 'unchecked')], open_issues: 0 },
];

describe('parseEvent', () => {
  it('reads a started and a finished event', () => {
    expect(
      liveEvents.parseEvent(
        '{"type":"started","host":"a.test","repo":null,"at":"t"}',
      ),
    ).toMatchObject({ type: 'started' });
    expect(
      liveEvents.parseEvent(
        '{"type":"finished","host":"a.test","at":"t","reachable":true}',
      ),
    ).toMatchObject({ type: 'finished' });
  });

  it.each([
    'not json',
    'null',
    '3',
    '{"type":"other","host":"a","at":"t"}',
    '{"type":"started"}',
  ])('ignores %s', (data) => {
    expect(liveEvents.parseEvent(data)).toBeNull();
  });
});

describe('stateAfter', () => {
  const finished = {
    type: 'finished',
    host: 'a',
    repo: null,
    at: 't',
  } as const;

  it('is unreachable when the site did not answer', () => {
    expect(liveEvents.stateAfter({ ...finished, reachable: false })).toBe(
      'unreachable',
    );
  });

  it('is failing with errors, warning with only warnings, and ok otherwise', () => {
    expect(
      liveEvents.stateAfter({ ...finished, reachable: true, errors: 1 }),
    ).toBe('failing');
    expect(
      liveEvents.stateAfter({ ...finished, reachable: true, warnings: 1 }),
    ).toBe('warning');
    expect(liveEvents.stateAfter({ ...finished, reachable: true })).toBe('ok');
  });
});

describe('applyEvent', () => {
  it('marks only the named site of the named repository as running', () => {
    const next = liveEvents.applyEvent(repos, {
      type: 'started',
      host: 'a.test',
      repo: 'acme/site',
      at: 't',
    });
    expect(next[0]?.sites.map((s) => s.state)).toEqual(['running', 'ok']);
    expect(next[1]?.sites[0]?.state).toBe('unchecked');
  });

  it('settles a site on what the check found', () => {
    const next = liveEvents.applyEvent(repos, {
      type: 'finished',
      host: 'b.test',
      repo: 'acme/site',
      reachable: true,
      errors: 2,
      warnings: 1,
      hints: 4,
      at: 'later',
    });
    expect(next[0]?.sites[1]).toMatchObject({
      state: 'failing',
      errors: 2,
      warnings: 1,
      hints: 4,
      checked_at: 'later',
    });
  });

  it('keeps the last counts when the site did not answer', () => {
    const before: RepoStatus[] = [
      {
        repo: null,
        sites: [{ ...site('a.test', 'ok'), errors: 3 }],
        open_issues: 0,
      },
    ];
    const next = liveEvents.applyEvent(before, {
      type: 'finished',
      host: 'a.test',
      repo: null,
      reachable: false,
      at: 't',
    });
    expect(next[0]?.sites[0]).toMatchObject({
      state: 'unreachable',
      errors: 3,
    });
  });

  it('ignores a site it does not show', () => {
    expect(
      liveEvents.applyEvent(repos, {
        type: 'started',
        host: 'z.test',
        repo: null,
        at: 't',
      }),
    ).toEqual(repos);
  });
});

describe('tally', () => {
  it('counts the sites in each state', () => {
    expect(liveEvents.tally(repos)).toEqual({
      running: 0,
      unchecked: 1,
      unreachable: 0,
      failing: 0,
      warning: 0,
      ok: 2,
    });
  });
});

const streamConnection = new StreamConnection();

/** A fake tab and clock: change what it shows and move time on by hand. */
function fake(visible = true) {
  const state = { visible, now: 0 };
  const visibility: (() => void)[] = [];
  const hide: (() => void)[] = [];
  const show: ((persisted: boolean) => void)[] = [];
  const timers = new Map<TimerHandle, { at: number; handler: () => void }>();
  let next = 1;
  const environment: Environment = {
    visible: () => state.visible,
    onVisibilityChange: (handler) => {
      visibility.push(handler);
      return () => visibility.splice(visibility.indexOf(handler), 1);
    },
    onPageHide: (handler) => {
      hide.push(handler);
      return () => hide.splice(hide.indexOf(handler), 1);
    },
    onPageShow: (handler) => {
      show.push(handler);
      return () => show.splice(show.indexOf(handler), 1);
    },
    setTimeout: (handler, ms) => {
      const id = next;
      next += 1;
      timers.set(id, { at: state.now + ms, handler });
      return id;
    },
    clearTimeout: (timer) => {
      timers.delete(timer);
    },
  };
  const log: string[] = [];
  const stream = {
    open: () => log.push('open'),
    close: () => log.push('close'),
  };
  return {
    environment,
    stream,
    log,
    listeners: () => visibility.length + hide.length + show.length,
    setVisible(value: boolean) {
      state.visible = value;
      for (const handler of visibility) {
        handler();
      }
    },
    advance(ms: number) {
      state.now += ms;
      for (const [id, timer] of timers) {
        if (timer.at <= state.now) {
          timers.delete(id);
          timer.handler();
        }
      }
    },
    pagehide: () => {
      for (const handler of hide) {
        handler();
      }
    },
    pageshow: (persisted: boolean) => {
      for (const handler of show) {
        handler(persisted);
      }
    },
  };
}

describe('keepStreamWhileVisible', () => {
  it('opens the stream at once when the tab is showing, and not when it is hidden', () => {
    const shown = fake(true);
    streamConnection.keepStreamWhileVisible(shown.stream, shown.environment);
    expect(shown.log).toEqual(['open']);
    const hidden = fake(false);
    streamConnection.keepStreamWhileVisible(hidden.stream, hidden.environment);
    expect(hidden.log).toEqual([]);
  });

  it('closes the stream once the tab has been hidden for the grace period, not before', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.setVisible(false);
    tab.advance(HIDDEN_GRACE_MS - 1);
    expect(tab.log).toEqual(['open']);
    tab.advance(1);
    expect(tab.log).toEqual(['open', 'close']);
  });

  it('keeps the stream when the tab is shown again within the grace period', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.setVisible(false);
    tab.advance(10_000);
    tab.setVisible(true);
    tab.advance(HIDDEN_GRACE_MS * 2);
    expect(tab.log).toEqual(['open']);
  });

  it('opens it again when the tab is shown after the stream was closed', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.setVisible(false);
    tab.advance(HIDDEN_GRACE_MS);
    tab.setVisible(true);
    expect(tab.log).toEqual(['open', 'close', 'open']);
  });

  it('opens it once, however often the tab reports it is showing', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.setVisible(true);
    tab.setVisible(true);
    expect(tab.log).toEqual(['open']);
  });

  it('closes it at once when the page is put away, and ends the wait that was running', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.setVisible(false);
    tab.pagehide();
    expect(tab.log).toEqual(['open', 'close']);
    tab.advance(HIDDEN_GRACE_MS);
    expect(tab.log).toEqual(['open', 'close']);
  });

  it('opens it again when the page comes back from the back-forward cache, and ignores an ordinary show', () => {
    const tab = fake();
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.pagehide();
    tab.pageshow(false);
    expect(tab.log).toEqual(['open', 'close']);
    tab.pageshow(true);
    expect(tab.log).toEqual(['open', 'close', 'open']);
  });

  it('closes the stream, stops its timer and lets go of every listener when stopped', () => {
    const tab = fake();
    const stop = streamConnection.keepStreamWhileVisible(
      tab.stream,
      tab.environment,
    );
    tab.setVisible(false);
    stop();
    expect(tab.log).toEqual(['open', 'close']);
    expect(tab.listeners()).toBe(0);
    tab.advance(HIDDEN_GRACE_MS);
    expect(tab.log).toEqual(['open', 'close']);
  });

  it('does nothing about a tab that is hidden and was never open', () => {
    const tab = fake(false);
    streamConnection.keepStreamWhileVisible(tab.stream, tab.environment);
    tab.advance(HIDDEN_GRACE_MS * 2);
    expect(tab.log).toEqual([]);
  });
});
