import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';
import {
  DisabledIssueCloser,
  IssueEventHandler,
} from '@/domain/modules/following/service';
import { MAX_REOPENS } from '@/domain/modules/publishing';
import { GithubApiClient, GitHubSettings } from '@/domain/modules/client';
import { publisherOf } from '../../../helpers/suite-parts';
import { github, said } from '../../../helpers/fake-github';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';
import { GITHUB_ENV } from '../../../helpers/github';
import { captureLogs } from '../../../helpers/logs';
import type { IssueState } from '@/domain/modules/issues';

/** A handler over a fresh database, built the way the suite builds it. */
const botHandler = () => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  const graph = services(db);
  return new IssueEventHandler(graph.issues.state, publisherOf(db));
};

const SLUG = 'plumbline-test';
const bot = `${SLUG}[bot]`;
const CHECK = 'seo-viewport';

const setup = async (state: IssueState = 'open', reopens = 0) => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  await services(db).issues.state.saveIssue('acme/site', 'site.test', CHECK, {
    number: 12,
    state,
    signature: 'sig',
    reopens,
  });
  return db;
};

const event = (action: string, sender = 'someone', number = 12) => ({
  action,
  repository: { full_name: 'acme/site' },
  issue: { number },
  sender: { login: sender },
});

const stored = async (db: Awaited<ReturnType<typeof setup>>) =>
  services(db).issues.state.issueOf('acme/site', 'site.test', CHECK);

describe('botLogin', () => {
  it('is the name GitHub gives the account of an app', () => {
    expect(botHandler().botLogin('plumbline')).toBe('plumbline[bot]');
  });
});

describe('handleIssueEvent', () => {
  it('reopens an issue a person closed while the problem is still there, and says why', async () => {
    const db = await setup();
    const { api, requests } = github();
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed'),
      async () => api,
    );
    expect(requests[0]).toMatchObject({
      method: 'PATCH',
      path: '/repos/acme/site/issues/12',
      body: { state: 'open', state_reason: 'reopened' },
    });
    expect(said(requests)[0]).toContain('Please do not close this issue');
    expect(said(requests)[0]).toContain('seo-viewport: off');
    expect(await stored(db)).toEqual({
      number: 12,
      state: 'open',
      signature: 'sig',
      reopens: 1,
    });
  });

  it(`reopens it ${MAX_REOPENS} times and then leaves it closed, saying so`, async () => {
    const db = await setup();
    const { api, requests } = github();
    for (let n = 1; n <= MAX_REOPENS; n += 1) {
      await services(db).following.events.handleIssueEvent(
        SLUG,
        event('closed'),
        async () => api,
      );
      const issue = await stored(db);
      expect(issue?.reopens).toBe(n);
      expect(issue?.state).toBe('open');
    }
    const before = requests.length;
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed'),
      async () => api,
    );
    expect(await stored(db)).toMatchObject({
      state: 'dismissed',
      reopens: MAX_REOPENS,
    });
    expect(requests.slice(before).map((r) => r.method)).toEqual(['POST']);
    expect(said(requests).at(-1)).toContain('will not reopen it');
  });

  it('keeps the history of the issue as it is reopened', async () => {
    const db = await setup();
    const { api } = github();
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed'),
      async () => api,
    );
    const history = await graphOf(db).issues.history.issuesOf(
      'acme/site',
      'site.test',
    );
    expect(history.map((index) => [index.number, index.state])).toEqual([
      [12, 'open'],
    ]);
  });

  it('asks GitHub for nothing when it has nothing to answer', async () => {
    let asked = 0;
    const makeApi = async () => {
      asked += 1;
      return github().api;
    };
    const db = await setup('fixed');
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed'),
      makeApi,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('edited'),
      makeApi,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed', 'someone', 99),
      makeApi,
    );
    expect(asked).toBe(0);
  });

  it('leaves an issue the app closed as it is when it is closed again', async () => {
    const db = await setup('fixed');
    const { api, requests } = github();
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed'),
      async () => api,
    );
    const issue = await stored(db);
    expect(issue?.state).toBe('fixed');
    expect(requests).toEqual([]);
  });

  it.each(['fixed', 'dismissed'] as const)(
    'notes that a person reopened an issue that was %s',
    async (state) => {
      const db = await setup(state, 2);
      const { api, requests } = github();
      await services(db).following.events.handleIssueEvent(
        SLUG,
        event('reopened'),
        async () => api,
      );
      expect(await stored(db)).toMatchObject({ state: 'open', reopens: 2 });
      expect(requests).toEqual([]);
    },
  );

  it('ignores what the app did itself, and does not answer its own reopening', async () => {
    const db = await setup();
    const { api, requests } = github();
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed', bot),
      async () => api,
    );
    const issue = await stored(db);
    expect(issue?.state).toBe('open');
    const closed = await setup('fixed');
    await services(closed).following.events.handleIssueEvent(
      SLUG,
      event('reopened', bot),
      async () => api,
    );
    const closedIssue = await services(closed).issues.state.issueOf(
      'acme/site',
      'site.test',
      CHECK,
    );
    expect(closedIssue?.state).toBe('fixed');
    expect(requests).toEqual([]);
  });

  it('forgets an issue that was deleted, whoever deleted it', async () => {
    for (const sender of ['someone', bot]) {
      const db = await setup();
      const { api } = github();
      await services(db).following.events.handleIssueEvent(
        SLUG,
        event('deleted', sender),
        async () => api,
      );
      expect(await stored(db)).toBeUndefined();
    }
  });

  it('ignores an issue the app did not open, in this or another repository', async () => {
    const db = await setup();
    const { api, requests } = github();
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('closed', 'someone', 99),
      async () => api,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      { ...event('closed'), repository: { full_name: 'acme/other' } },
      async () => api,
    );
    const issue = await stored(db);
    expect(issue?.state).toBe('open');
    expect(requests).toEqual([]);
  });

  it('ignores other changes to its issues, and a delivery with no issue or repository', async () => {
    const db = await setup();
    const { api, requests } = github();
    const make = async () => api;
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('edited'),
      make,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      event('labeled'),
      make,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      { action: 'closed' },
      make,
    );
    await services(db).following.events.handleIssueEvent(
      SLUG,
      { action: 'closed', issue: { number: 12 } },
      make,
    );
    const issue = await stored(db);
    expect(issue?.state).toBe('open');
    expect(requests).toEqual([]);
  });
});

const gitHubSettings = new GitHubSettings();

const logs = captureLogs();

/** Matches check run or issue call. */
const CHECK_RUN_OR_ISSUE_CALL = /(?:check-runs|issues$)/u;

const config = gitHubSettings.readGitHubConfig(GITHUB_ENV)!;

/** A GitHub that answers every request and remembers them. */
function recordingGitHub() {
  const calls: string[] = [];
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const path = String(input).replace('https://api.github.com', '');
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    return path.endsWith('/access_tokens')
      ? Response.json({ token: 'ghs_1' })
      : Response.json({ number: 12, state: 'closed' });
  }) as typeof fetch;
  return { fetcher, calls };
}

const setupOpenIssues = async () => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  await graphOf(db).domains.repository.addDomain(7, 'site.test', 'acme/site');
  await graphOf(db).github.links.saveRepos(7, 5, [
    { full_name: 'acme/site', default_branch: 'main', hosts: ['site.test'] },
  ]);
  for (const [check, number] of [
    ['seo-viewport', 12],
    ['seo-links', 13],
  ] as const) {
    await services(db).issues.state.saveIssue('acme/site', 'site.test', check, {
      number,
      state: 'open',
      signature: 'sig',
      reopens: 0,
    });
  }
  return db;
};

/** A closer over `db` that talks to GitHub through `fetcher`. */
const closerOf = (
  db: Awaited<ReturnType<typeof setupOpenIssues>>,
  fetcher: typeof fetch,
  appConfig: typeof config | null = config,
) => {
  const graph = services(db);
  const api = new GithubApiClient(appConfig, fetcher);
  return new DisabledIssueCloser(
    {
      installationOfRepo: async (repo: string) =>
        graph.github.links.installationOfRepo(repo),
      isConfigured: () => api.config !== null,
      installationClient: async (installationId: number) =>
        api.installationClient(installationId),
    },
    publisherOf(db),
  );
};

const NO_PAUSE = { pause: async () => undefined };

describe('closeIssuesOfDisabled', () => {
  it('closes the issues without opening or editing anything else', async () => {
    const db = await setupOpenIssues();
    const { fetcher, calls } = recordingGitHub();
    await closerOf(db, fetcher).closeIssuesOfDisabled('acme/site', NO_PAUSE);
    expect(calls.filter((c) => CHECK_RUN_OR_ISSUE_CALL.test(c))).toEqual([]);
    const issues = await services(db).issues.state.issuesOfHost(
      'acme/site',
      'site.test',
    );
    expect(Array.from(issues.values(), (issue) => issue.state)).toEqual([
      'fixed',
      'fixed',
    ]);
  });

  it('still turns checks off when GitHub is not set up or does not know the repository', async () => {
    const db = await setupOpenIssues();
    const { fetcher, calls } = recordingGitHub();
    await closerOf(db, fetcher, null).closeIssuesOfDisabled('acme/site');
    await closerOf(db, fetcher).closeIssuesOfDisabled('acme/unknown');
    expect(calls).toEqual([]);
  });

  it('logs a failure to close and does not throw', async () => {
    const db = await setupOpenIssues();
    const failing = (async () =>
      new Response('no', { status: 500 })) as typeof fetch;
    await expect(
      closerOf(db, failing).closeIssuesOfDisabled('acme/site'),
    ).resolves.toBeUndefined();
    expect(logs.args('error')).not.toEqual([]);
  });
});
