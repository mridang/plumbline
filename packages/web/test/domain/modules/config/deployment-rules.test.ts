import { describe, expect, it } from '@jest/globals';

import { GitHubClient } from '@/lib/github';
import { Services } from '@/domain/services';

import { createDatabase } from '@/domain/db';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const { deploymentRules } = new Services(
  createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
  {},
).config;

/** A GitHub that serves `plumbline.yaml` with this text, or answers `status` for any file. */
const github = (yaml: string | null, status = 404) =>
  new GitHubClient('t', (async (input: unknown) =>
    yaml !== null && String(input).includes('plumbline.yaml')
      ? new Response(yaml)
      : new Response('no', { status })) as typeof fetch);

const target = {
  repo: 'acme/site',
  sha: 'abc',
  environment: 'production',
} as const;

describe('rulesFor', () => {
  it('uses the default rules, unread, when there is no client or no commit', async () => {
    const noClient = await deploymentRules.rulesFor(null, target);
    const noCommit = await deploymentRules.rulesFor(github('enabled: false'), {
      ...target,
      sha: null,
    });
    expect([noClient.read, noClient.enabled]).toEqual([false, true]);
    expect([noCommit.read, noCommit.enabled]).toEqual([false, true]);
    expect(noClient.liveChecks.size).toBeGreaterThan(0);
  });

  it('reads the rules from the file at the commit', async () => {
    const rules = await deploymentRules.rulesFor(
      github('enabled: false'),
      target,
    );
    expect([rules.read, rules.enabled, rules.source]).toEqual([
      true,
      false,
      'plumbline.yaml',
    ]);
  });

  it('is read when the repository has no file, with the default rules', async () => {
    const rules = await deploymentRules.rulesFor(github(null), target);
    expect([rules.read, rules.enabled, rules.problems]).toEqual([
      true,
      true,
      [],
    ]);
  });

  it('says so, and counts the file as unread, when it cannot be read', async () => {
    const rules = await deploymentRules.rulesFor(github(null, 500), target);
    expect(rules.read).toBe(false);
    expect(rules.problems).toHaveLength(1);
  });
});
