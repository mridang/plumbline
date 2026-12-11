import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { github } from '../../helpers/fake-github';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';

const SLUG = 'plumbline-test';
const CHECK = 'seo-viewport';

const setup = async () => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  await services(db).issues.state.saveIssue('acme/site', 'site.test', CHECK, {
    number: 12,
    state: 'open',
    signature: 'sig',
    reopens: 0,
  });
  return db;
};

const event = (action: string) => ({
  action,
  repository: { full_name: 'acme/site' },
  issue: { number: 12 },
  sender: { login: 'someone' },
});

describe('ApplyIssueEvent in a repository whose checks are off', () => {
  it('ignores a closed issue: nothing is reopened and no comment is made', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepo(1, 'acme/site');
    const { api, requests } = github();
    await services(db).applyIssueEvent.run(
      SLUG,
      event('closed'),
      async () => api,
    );
    expect(requests).toEqual([]);
    const issue = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      CHECK,
    );
    expect(issue?.state).toBe('open');
  });

  it('follows the event once the checks are on', async () => {
    const db = await setup();
    const { api } = github();
    await services(db).applyIssueEvent.run(
      SLUG,
      event('closed'),
      async () => api,
    );
    const issue = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      CHECK,
    );
    expect(issue?.reopens).toBe(1);
  });
});
