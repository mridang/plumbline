import { describe, expect, it } from '@jest/globals';

import { LiveEvents } from '@/domain/modules/live/events';
import type { RepoStatus } from '@/domain/workflows';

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
