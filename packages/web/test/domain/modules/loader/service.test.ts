import { describe, expect, it } from '@jest/globals';

import { GitHubClient } from '@/lib/github';
import { Services } from '@/domain/services';
import { CONFIG_MAX_BYTES } from '@/domain/modules/loader/model';

import { createDatabase } from '@/domain/db';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

/** Matches a contents API path with its ref query. */
const CONTENTS_REQUEST_PATH = /\/contents\/([^?]+)\?ref=(.+)$/u;
/** Matches the unreadable plumbline.yaml message. */
const YAML_UNREADABLE_MESSAGE =
  /^plumbline\.yaml could not be read from GitHub/u;

const { loader, deploymentRules } = new Services(
  createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
  {},
);

/** A GitHub that records its requests; `files` are the repository's files by name (a number is the status to answer with). */
function github(files: Record<string, string | number> = {}) {
  const calls: { method: string; path: string }[] = [];
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const path = String(input).replace('https://api.github.com', '');
    calls.push({ method: init?.method ?? 'GET', path });
    const file = CONTENTS_REQUEST_PATH.exec(path);
    const content = file ? files[decodeURIComponent(file[1]!)] : undefined;
    return typeof content === 'string'
      ? new Response(content)
      : new Response('no', { status: content ?? 404 });
  }) as typeof fetch;
  return { fetcher, calls };
}

const paths = (calls: { method: string; path: string }[]) =>
  calls.map((c) => `${c.method} ${c.path}`);

describe('loadConfig', () => {
  const api = (files: Record<string, string | number>) =>
    new GitHubClient('t', github(files).fetcher);

  it('reads the first configuration file the repository has, at the commit', async () => {
    const { fetcher, calls } = github({ 'plumbline.yml': 'issues: off\n' });
    const result = await loader.loadConfig(
      new GitHubClient('t', fetcher),
      'acme/site',
      'abc',
    );
    expect(result.loaded).toMatchObject({
      path: 'plumbline.yml',
      issues: 'off',
    });
    expect(result.unreadable).toBeNull();
    expect(paths(calls)).toEqual([
      'GET /repos/acme/site/contents/plumbline.yaml?ref=abc',
      'GET /repos/acme/site/contents/plumbline.yml?ref=abc',
    ]);
  });

  it('finds nothing and no problem in a repository with no file', async () => {
    expect(await loader.loadConfig(api({}), 'acme/site', 'abc')).toEqual({
      loaded: null,
      unreadable: null,
    });
  });

  it('says so when GitHub fails in another way', async () => {
    const result = await loader.loadConfig(
      api({ 'plumbline.yaml': 500 }),
      'acme/site',
      'abc',
    );
    expect(result.loaded).toBeNull();
    expect(result.unreadable).toMatch(YAML_UNREADABLE_MESSAGE);
  });
});

describe('loadConfig, a file that is too long', () => {
  it('is ignored with a sentence that says why', async () => {
    const huge = `# ${'x'.repeat(CONFIG_MAX_BYTES + 10)}`;
    const { fetcher } = github({ 'plumbline.yaml': huge });
    const result = await loader.loadConfig(
      new GitHubClient('t', fetcher),
      'acme/site',
      'abc',
    );
    expect(result.loaded).toBeNull();
    expect(result.unreadable).toBe(
      'plumbline.yaml is longer than 32 KB, so it was ignored and the default rules were used.',
    );
  });
});

/** A GitHub that serves `plumbline.yaml` with this text, or answers `status` for any file. */
const githubServing = (yaml: string | null, status = 404) =>
  new GitHubClient('t', async (input: unknown) =>
    yaml !== null && String(input).includes('plumbline.yaml')
      ? new Response(yaml)
      : new Response('no', { status }),
  );

const target = {
  repo: 'acme/site',
  sha: 'abc',
  environment: 'production',
} as const;

describe('rulesFor', () => {
  it('uses the default rules, unread, when there is no client or no commit', async () => {
    const noClient = await deploymentRules.rulesFor(null, target);
    const noCommit = await deploymentRules.rulesFor(
      githubServing('enabled: false'),
      {
        ...target,
        sha: null,
      },
    );
    expect([noClient.read, noClient.enabled]).toEqual([false, true]);
    expect([noCommit.read, noCommit.enabled]).toEqual([false, true]);
    expect(noClient.liveChecks.size).toBeGreaterThan(0);
  });

  it('reads the rules from the file at the commit', async () => {
    const rules = await deploymentRules.rulesFor(
      githubServing('enabled: false'),
      target,
    );
    expect([rules.read, rules.enabled, rules.source]).toEqual([
      true,
      false,
      'plumbline.yaml',
    ]);
  });

  it('is read when the repository has no file, with the default rules', async () => {
    const rules = await deploymentRules.rulesFor(githubServing(null), target);
    expect([rules.read, rules.enabled, rules.problems]).toEqual([
      true,
      true,
      [],
    ]);
  });

  it('says so, and counts the file as unread, when it cannot be read', async () => {
    const rules = await deploymentRules.rulesFor(
      githubServing(null, 500),
      target,
    );
    expect(rules.read).toBe(false);
    expect(rules.problems).toHaveLength(1);
  });
});
