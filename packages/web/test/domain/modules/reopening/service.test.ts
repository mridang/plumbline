import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';
import { GitHubCalls } from '@/domain/modules/closing';
import { IssueReopener } from '@/domain/modules/reopening';
import { MAX_REOPENS } from '@/domain/modules/reopening/model';
import { github, said } from '../../../helpers/fake-github';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { graphOf } from '../../../helpers/graph';
import type { ReopenInput } from '@/domain/modules/reopening/model';

const database = () => createDatabase(sqliteD1(...APP_MIGRATIONS).d1);

/** A reopener over `db`, built the way the app builds it. */
const reopenerOf = (db: ReturnType<typeof database>) => {
  const graph = graphOf(db);
  return new IssueReopener(
    graph.issues.state,
    graph.narrative,
    new GitHubCalls(),
  );
};

/** A closed issue a person closed, reopened `reopens` times before. */
const closedIssue = (reopens: number): ReopenInput => ({
  repo: 'acme/site',
  host: 'site.test',
  check: 'seo-viewport',
  issue: { number: 12, state: 'dismissed', signature: 'sig', reopens },
});

describe('reopenIssue', () => {
  it('edits the issue back to open', async () => {
    const reopener = reopenerOf(database());
    const { api, requests } = github();
    await reopener.reopenIssue(api, closedIssue(0));
    expect(requests[0]).toMatchObject({
      method: 'PATCH',
      path: '/repos/acme/site/issues/12',
      body: { state: 'open', state_reason: 'reopened' },
    });
  });

  it('counts the reopening on the stored issue', async () => {
    const db = database();
    const { api } = github();
    await reopenerOf(db).reopenIssue(api, closedIssue(1));
    expect(
      await graphOf(db).issues.state.issueOf(
        'acme/site',
        'site.test',
        'seo-viewport',
      ),
    ).toMatchObject({ state: 'open', reopens: 2 });
  });

  it('says on the issue that it was reopened', async () => {
    const { api, requests } = github();
    await reopenerOf(database()).reopenIssue(api, closedIssue(0));
    expect(said(requests)).toHaveLength(1);
  });

  it('returns true when it reopened the issue', async () => {
    const { api } = github();
    expect(await reopenerOf(database()).reopenIssue(api, closedIssue(0))).toBe(
      true,
    );
  });

  it(`leaves the issue closed, marked dismissed, once it was reopened ${MAX_REOPENS} times`, async () => {
    const db = database();
    const { api, requests } = github();
    const reopened = await reopenerOf(db).reopenIssue(
      api,
      closedIssue(MAX_REOPENS),
    );
    expect(reopened).toBe(false);
    expect(requests.some((request) => request.method === 'PATCH')).toBe(false);
    expect(
      await graphOf(db).issues.state.issueOf(
        'acme/site',
        'site.test',
        'seo-viewport',
      ),
    ).toMatchObject({ state: 'dismissed', reopens: MAX_REOPENS });
  });

  it('says on the issue that it is left closed', async () => {
    const { api, requests } = github();
    await reopenerOf(database()).reopenIssue(api, closedIssue(MAX_REOPENS));
    expect(said(requests)).toHaveLength(1);
  });
});
