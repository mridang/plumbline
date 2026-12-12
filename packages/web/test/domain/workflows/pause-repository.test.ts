import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { GithubApiClient, GitHubSettings } from '@/domain/modules/github';
import { DisabledIssueCloser } from '@/domain/modules/issues';
import { PauseRepository } from '@/domain/workflows';
import { publisherOf } from '../../helpers/suite-parts';

import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { GITHUB_ENV } from '../modules/github/github-test-kit';
import { graphOf } from '../../helpers/graph';

const gitHubSettings = new GitHubSettings();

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

const now = () => new Date('2026-01-01T00:00:00.000Z');

/** The workflow over `db` that talks to GitHub through `fetcher` and hands closings to `background`. */
const pauseOf = (
  db: Awaited<ReturnType<typeof setup>>,
  fetcher: typeof fetch,
  background: (work: Promise<unknown>) => void,
) => {
  const graph = services(db);
  const api = new GithubApiClient(config, fetcher);
  return new PauseRepository({
    disabled: graph.repositories.disabled,
    issues: {
      disabledCloser: new DisabledIssueCloser(
        {
          installationOfRepo: async (repo: string) =>
            graph.github.links.installationOfRepo(repo),
          isConfigured: () => api.config !== null,
          installationClient: async (installationId: number) =>
            api.installationClient(installationId),
        },
        publisherOf(db),
      ),
    },
    background,
  });
};

const NO_PAUSE = { pause: async () => undefined };

describe('PauseRepository', () => {
  it('stores the flag before anything else, and hands the closing to the background', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    const jobs: Promise<unknown>[] = [];
    await graphOf(db).domains.repository.markChecking(
      7,
      'site.test',
      now().toISOString(),
    );
    await pauseOf(db, fetcher, (work) => jobs.push(work)).run(7, 'acme/site', {
      now,
      ...NO_PAUSE,
    });
    expect(
      await services(db).repositories.disabled.isRepoDisabled('acme/site'),
    ).toBe(true);
    expect(calls).toEqual([]);
    expect(jobs).toHaveLength(1);
    await Promise.all(jobs);
    expect(
      calls
        .filter((c) => c.startsWith('PATCH'))
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual([
      'PATCH /repos/acme/site/issues/12',
      'PATCH /repos/acme/site/issues/13',
    ]);
    expect(
      calls.filter((c) => c.startsWith('POST') && c.endsWith('/comments')),
    ).toHaveLength(2);
  });

  it('does nothing more when the checks were already off', async () => {
    const db = await setup();
    const { fetcher } = github();
    const jobs: Promise<unknown>[] = [];
    const pause = pauseOf(db, fetcher, (work) => jobs.push(work));
    const deps = { now, ...NO_PAUSE };
    await pause.run(7, 'acme/site', deps);
    await pause.run(7, 'acme/site', deps);
    expect(jobs).toHaveLength(1);
  });
});
