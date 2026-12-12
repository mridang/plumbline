import { describe, expect, it } from '@jest/globals';

import { GitHubClient } from '@/lib/github';
import {
  CHECKED_EVENT,
  FAILED_EVENT,
  MAX_DISPATCHED,
} from '@/domain/modules/dispatching/model';
import { RunDispatcher } from '@/domain/modules/dispatching';
import { reportWriter } from '../../../helpers/suite-parts';
import { captureLogs } from '../../../helpers/logs';
import type { StoredFinding } from '@/domain/modules/dispatching/model';

const logs = captureLogs();

const dispatcher = new RunDispatcher(reportWriter());

/** Matches an at-mention or markdown https link. */
const MENTION_OR_MARKDOWN_LINK = /@[a-z]|\]\(https:\/\//u;

const found = (
  severity: StoredFinding['severity'],
  message = 'm',
): StoredFinding => ({ id: 'seo-viewport', severity, message });

const run = (findings: StoredFinding[]) => ({
  repo: 'acme/site',
  environment: 'production' as const,
  url: 'https://site.test/',
  sha: 'abc',
  findings,
});

describe('payloadOf', () => {
  it('carries the address, the commit, the conclusion and the counts', () => {
    expect(
      dispatcher.payloadOf(
        run([found('error'), found('warning'), found('hint')]),
      ),
    ).toMatchObject({
      version: 1,
      environment: 'production',
      url: 'https://site.test/',
      host: 'site.test',
      sha: 'abc',
      conclusion: 'failure',
      errors: 1,
      warnings: 1,
      hints: 1,
    });
  });

  it('stays within the ten properties GitHub allows', () => {
    expect(Object.keys(dispatcher.payloadOf(run([])))).toHaveLength(10);
  });

  it('lists no more findings than the limit, and makes their text safe', () => {
    const many = Array.from({ length: MAX_DISPATCHED + 5 }, () =>
      found('warning', '@someone [x](https://evil.test)'),
    );
    const { findings } = dispatcher.payloadOf(run(many)) as {
      findings: { message: string }[];
    };
    expect(findings).toHaveLength(MAX_DISPATCHED);
    expect(findings[0]?.message).not.toMatch(MENTION_OR_MARKDOWN_LINK);
  });
});

describe('eventsFor', () => {
  it('sends checked after every run', () => {
    expect(dispatcher.eventsFor(run([]))).toEqual([CHECKED_EVENT]);
    expect(dispatcher.eventsFor(run([found('warning')]))).toEqual([
      CHECKED_EVENT,
    ]);
  });

  it('sends failed as well when there are errors', () => {
    expect(dispatcher.eventsFor(run([found('error')]))).toEqual([
      CHECKED_EVENT,
      FAILED_EVENT,
    ]);
  });
});

describe('dispatchRun', () => {
  const recording = (status = 204) => {
    const bodies: { url: string; body: Record<string, unknown> }[] = [];
    const fetcher = (async (input: unknown, init?: RequestInit) => {
      bodies.push({
        url: input instanceof Request ? input.url : String(input),

        // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
        body: JSON.parse(
          typeof init?.body === 'string' ? init.body : '',
        ) as Record<string, unknown>,
      });
      return new Response(null, { status });
    }) as typeof fetch;
    return { api: new GitHubClient('t', fetcher), bodies };
  };

  it('posts each event to the repository', async () => {
    const { api, bodies } = recording();
    await dispatcher.dispatchRun(api, run([found('error')]));
    expect(bodies.map((b) => b.url)).toEqual([
      'https://api.github.com/repos/acme/site/dispatches',
      'https://api.github.com/repos/acme/site/dispatches',
    ]);
    expect(bodies.map((b) => b.body['event_type'])).toEqual([
      CHECKED_EVENT,
      FAILED_EVENT,
    ]);
    expect(bodies[0]?.body['client_payload']).toMatchObject({ errors: 1 });
  });

  it('logs a refusal, says what permission is missing, and does not throw', async () => {
    const { api, bodies } = recording(403);
    await expect(
      dispatcher.dispatchRun(api, run([found('error')])),
    ).resolves.toBeUndefined();
    expect(bodies).toHaveLength(1);
    expect(String(logs.args('error')[0]?.[0])).toContain('Contents permission');
  });
});
