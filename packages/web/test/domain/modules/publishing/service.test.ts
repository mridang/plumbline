import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { publisherOf } from '../../../helpers/suite-parts';

import { github } from '../../../helpers/fake-github';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import type { StoredFinding } from '@/domain/modules/publishing';

/** Matches a lowercase hexadecimal string of 16 characters. */
const HEX_16_PATTERN = /^[0-9a-f]{16}$/u;

const database = () => createDatabase(sqliteD1(...APP_MIGRATIONS).d1);

const publisher = publisherOf(database());

const error: StoredFinding = {
  id: 'seo-viewport',
  severity: 'error',
  message: 'no viewport',
};
const other: StoredFinding = {
  id: 'seo-http-status',
  severity: 'error',
  message: 'status 500',
};

describe('signatureOf', () => {
  it('is empty for no findings, and the same for the same findings in any order', async () => {
    expect(await publisher.signatureOf([])).toBe('');
    expect(await publisher.signatureOf([error, other])).toBe(
      await publisher.signatureOf([other, error]),
    );
    expect(await publisher.signatureOf([error])).toMatch(HEX_16_PATTERN);
  });

  it('differs when the findings differ', async () => {
    const signature = await publisher.signatureOf([error]);
    expect(signature).not.toBe(await publisher.signatureOf([other]));
    expect(signature).not.toBe(await publisher.signatureOf([error, other]));
  });
});

describe('originOf', () => {
  it('looks the pull request up once however many times it is asked', async () => {
    const { api, requests } = github({
      'GET /repos/acme/site/commits/abc1234def/pulls': [
        200,
        [{ number: 7, merged_at: null }],
      ],
    });
    const origin = publisher.originOf(api, 'acme/site', 'abc1234def');
    expect(await Promise.all([origin(), origin(), origin()])).toEqual([
      '#7 (commit `abc1234`)',
      '#7 (commit `abc1234`)',
      '#7 (commit `abc1234`)',
    ]);
    expect(requests).toHaveLength(1);
  });

  it('says the latest deployment when there is no commit, without asking', async () => {
    const { api, requests } = github();
    expect(await publisher.originOf(api, 'acme/site', null)()).toBe(
      'the latest deployment',
    );
    expect(requests).toEqual([]);
  });
});
