import { describe, expect, it } from '@jest/globals';

import { DeploymentDetector } from '@/domain/modules/github/sync/detector';
import { GithubSyncService } from '@/domain/modules/github/sync/sync';
import { Services } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteDatabase } from '../../../../helpers/db/sqlite-db';
import { githubWith } from '../../../../helpers/fake-installation';

/** The reader of repositories over a fresh database, built the way the GitHub service builds it. */
function syncOf(): GithubSyncService {
  const graph = new Services(sqliteDatabase(...APP_MIGRATIONS).db, {});
  return new GithubSyncService(new DeploymentDetector(graph.domains), {
    loadConfig: async (...args) => graph.config.loader.loadConfig(...args),
  });
}

describe('analyseRepo', () => {
  it('finds the hosts of a deployed application', async () => {
    const api = githubWith({
      'o/site': {
        files: { 'wrangler.jsonc': '{"route": "site.example.com/*"}' },
      },
    });
    expect(
      await syncOf().analyseRepo(api, {
        full_name: 'o/site',
        default_branch: 'main',
      }),
    ).toEqual({
      full_name: 'o/site',
      default_branch: 'main',
      hosts: ['site.example.com'],
      fallback: ['site.example.com'],
      declared: [],
    });
  });

  it('finds nothing in a repository that cannot be read', async () => {
    const api = githubWith({ 'o/gone': { files: {}, broken: true } });
    const analysed = await syncOf().analyseRepo(api, {
      full_name: 'o/gone',
      default_branch: 'main',
    });
    expect(analysed.hosts).toEqual([]);
  });
});
