import { describe, expect, it } from '@jest/globals';
import { CheckRunPublisher } from '@/domain/modules/checkruns';
import { CHECK_NAME } from '@/domain/modules/checkruns/model';
import { github } from '../../../helpers/fake-github';
import { reportWriter } from '../../../helpers/suite-parts';
import type { StoredFinding } from '@/domain/modules/checkruns/model';

const publisher = new CheckRunPublisher(reportWriter());

const error: StoredFinding = {
  id: 'seo-viewport',
  severity: 'error',
  message: 'no viewport',
};
const warning: StoredFinding = {
  id: 'seo-links',
  severity: 'warning',
  message: 'odd link',
};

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
