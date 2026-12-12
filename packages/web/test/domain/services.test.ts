import { describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db';
import { services } from '@/domain/services';
import { APP_MIGRATIONS } from '../helpers/db/migrations';
import { installCloudflareContext, sqliteD1 } from '../helpers/db/sqlite-d1';

describe('services', () => {
  it('builds one set of services for a database and hands it out again', () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    expect(services(db)).toBe(services(db));
    expect(services(createDatabase(sqliteD1(...APP_MIGRATIONS).d1))).not.toBe(
      services(db),
    );
  });

  it('builds one graph for the request’s binding, however often it is asked', () => {
    const restore = installCloudflareContext(sqliteD1(...APP_MIGRATIONS).d1);
    try {
      expect(services()).toBe(services());
    } finally {
      restore();
    }
  });

  it('is made of one member for each capability', () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const members = Object.keys(services(db));
    expect(members).toHaveLength(33);
    expect(members).toEqual(
      expect.arrayContaining([
        'applyIssueEvent',
        'badges',
        'checkSites',
        'access',
        'collectScanRun',
        'config',
        'domains',
        'eraseAccountData',
        'findDisabledRepos',
        'findDueSites',
        'findVisibleRepo',
        'github',
        'handleDeployment',
        'identity',
        'issues',
        'linkGithubAccount',
        'live',
        'mcp',
        'pauseRepository',
        'push',
        'queue',
        'reports',
        'repositories',
        'runQueuedScan',
        'scans',
        'siteOverview',
        'targets',
        'tokens',
        'cooldown',
        'sites',
        'syncAccountRepositories',
        'syncInstallation',
        'syncRepositoryDeployments',
      ]),
    );
  });
});
