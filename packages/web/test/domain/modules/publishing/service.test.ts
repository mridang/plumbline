import { describe, expect, it } from '@jest/globals';
import { createDatabase } from '@/domain/db';

import { CHECK_NAME } from '@/domain/modules/publishing';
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
const warning: StoredFinding = {
  id: 'seo-links',
  severity: 'warning',
  message: 'odd link',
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

describe('publishCheckRun', () => {
  const preview = {
    repo: 'acme/site',
    sha: 'abc1234',
    url: 'https://pr-3.site.test/',
    source: null,
    problems: [],
  };

  it.each([
    [[error], 'failure'],
    [[warning], 'neutral'],
    [[], 'success'],
  ] as const)('reports %j as %s', async (findings, conclusion) => {
    const { api, requests } = github();
    await publisher.publishCheckRun(api, {
      ...preview,
      findings: [...findings],
    });
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/repos/acme/site/check-runs',
      body: {
        name: CHECK_NAME,
        head_sha: 'abc1234',
        status: 'completed',
        conclusion,
        details_url: 'https://pr-3.site.test/',
      },
    });
  });

  it('opens the report from the check, and carries its id', async () => {
    const { api, requests } = github();
    await publisher.publishCheckRun(api, {
      ...preview,
      findings: [error],
      reportUrl: 'https://plumbline.test/r/abc',
      reportId: 'abc',
    });
    expect(requests[0]?.body).toMatchObject({
      details_url: 'https://plumbline.test/r/abc',
      external_id: 'abc',
      output: { text: expect.stringContaining('```json') },
    });
  });

  it('links the preview itself when there is no report', async () => {
    const { api, requests } = github();
    await publisher.publishCheckRun(api, { ...preview, findings: [error] });
    expect(requests[0]?.body).not.toHaveProperty('external_id');
  });

  it('carries the title and summary of the findings', async () => {
    const { api, requests } = github();
    await publisher.publishCheckRun(api, { ...preview, findings: [error] });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as { title: string; summary: string; }, which the values it was built from or the checks around it establish
    const output = requests[0]?.body['output'] as {
      title: string;
      summary: string;
    };
    expect(output.title).toBe(
      '1 error, 0 warnings and 0 hints on pr-3.site.test',
    );
    expect(output.summary).toContain('no viewport');
  });
});

describe('publishUnreachable', () => {
  it('explains on the commit why nothing was checked', async () => {
    const { api, requests } = github();
    await publisher.publishUnreachable(
      api,
      'acme/site',
      'abc1234',
      'https://pr-3.site.test/',
    );
    expect(requests[0]?.body).toMatchObject({
      head_sha: 'abc1234',
      conclusion: 'neutral',
      output: { title: 'The preview could not be reached' },
    });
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
