import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { GithubApiClient, GitHubSettings } from '@/domain/modules/github';
import { DisabledIssueCloser } from '@/domain/modules/issues/disabled-closer';
import { publisherOf } from '../../../helpers/suite-parts';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { GITHUB_ENV } from '../github/github-test-kit';
import { captureLogs } from '../../../helpers/logs';
import { graphOf } from '../../../helpers/graph';

const gitHubSettings = new GitHubSettings();

const logs = captureLogs();

/** Matches check run or issue call. */
const CHECK_RUN_OR_ISSUE_CALL = /(?:check-runs|issues$)/u;

const config = gitHubSettings.readGitHubConfig(GITHUB_ENV)!;

/** A GitHub that answers every request and remembers them. */
function github() {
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

const setup = async () => {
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
  db: Awaited<ReturnType<typeof setup>>,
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
    const db = await setup();
    const { fetcher, calls } = github();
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
    const db = await setup();
    const { fetcher, calls } = github();
    await closerOf(db, fetcher, null).closeIssuesOfDisabled('acme/site');
    await closerOf(db, fetcher).closeIssuesOfDisabled('acme/unknown');
    expect(calls).toEqual([]);
  });

  it('logs a failure to close and does not throw', async () => {
    const db = await setup();
    const failing = (async () =>
      new Response('no', { status: 500 })) as typeof fetch;
    await expect(
      closerOf(db, failing).closeIssuesOfDisabled('acme/site'),
    ).resolves.toBeUndefined();
    expect(logs.args('error')).not.toEqual([]);
  });
});
