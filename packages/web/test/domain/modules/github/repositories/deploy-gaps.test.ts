import { describe, expect, it } from '@jest/globals';
import { DeployGapRepository } from '@/domain/modules/github/repositories/deploy-gaps';

import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import { sqliteD1 } from '../../../../helpers/db/sqlite-d1';

/** Matches the deploy gaps autoindex in a query plan. */
const AUTOINDEX_PLAN =
  /USING (COVERING )?INDEX sqlite_autoindex_deploy_url_gaps_1/u;
/** Matches a scan step in a query plan. */
const SCAN_PLAN = /SCAN/u;

const made = () => {
  const { d1, raw } = sqliteD1(...APP_MIGRATIONS);
  return { db: createDatabase(d1), raw };
};

describe('noteGap and listGaps', () => {
  it('lists the environments of a repository whose deployment reported no address, by name', async () => {
    const { db } = made();
    await new DeployGapRepository(db).noteGap('o/site', 'prd_foo');
    await new DeployGapRepository(db).noteGap('o/site', 'production');
    await new DeployGapRepository(db).noteGap('o/other', 'production');
    expect(await new DeployGapRepository(db).listGaps('o/site')).toEqual([
      'prd_foo',
      'production',
    ]);
    expect(await new DeployGapRepository(db).listGaps('o/other')).toEqual([
      'production',
    ]);
    expect(await new DeployGapRepository(db).listGaps('o/none')).toEqual([]);
  });

  it('keeps one note for an environment, however often it is seen', async () => {
    const { db } = made();
    await new DeployGapRepository(db).noteGap('o/site', 'production', 't1');
    await new DeployGapRepository(db).noteGap('o/site', 'production', 't2');
    expect(await new DeployGapRepository(db).listGaps('o/site')).toEqual([
      'production',
    ]);
  });
});

describe('clearGap', () => {
  it('forgets one environment of one repository and nothing else', async () => {
    const { db } = made();
    await new DeployGapRepository(db).noteGap('o/site', 'production');
    await new DeployGapRepository(db).noteGap('o/site', 'prd_foo');
    await new DeployGapRepository(db).noteGap('o/other', 'production');
    await new DeployGapRepository(db).clearGap('o/site', 'production');
    expect(await new DeployGapRepository(db).listGaps('o/site')).toEqual([
      'prd_foo',
    ]);
    expect(await new DeployGapRepository(db).listGaps('o/other')).toEqual([
      'production',
    ]);
  });

  it('does nothing for an environment with no note', async () => {
    const { db } = made();
    await new DeployGapRepository(db).clearGap('o/site', 'production');
    expect(await new DeployGapRepository(db).listGaps('o/site')).toEqual([]);
  });
});

describe('the query plan', () => {
  it("reads a repository's notes through the primary key", () => {
    const { raw } = made();
    const plan = raw
      .prepare(
        'EXPLAIN QUERY PLAN SELECT environment FROM deploy_url_gaps WHERE repo = ? ORDER BY environment',
      )
      .all('o/site')
      .map((row) => String(row['detail']))
      .join(' ');
    expect(plan).toMatch(AUTOINDEX_PLAN);
    expect(plan).not.toMatch(SCAN_PLAN);
  });
});
