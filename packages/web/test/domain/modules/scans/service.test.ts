import { describe, expect, it } from '@jest/globals';
import {
  INTERACTIVE_SHARDS,
  JOBS_PATH,
  NDJSON,
  ScannerError,
  SiteUnreachableError,
} from '@/domain/modules/scans/model';
import { ScannerService, ScansService } from '@/domain/modules/scans/service';
import { testServices } from '../../../helpers/graph';
import type { SuiteJob } from '@/domain/modules/scans/model';
import type { ScannerNamespace } from '@/domain/modules/scans/ports';

const scanner = new ScannerService();

/** A stream that delivers `chunks` as they are given, whatever their line breaks. */
const streamOf = (...chunks: string[]): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });

const ready = '{"type":"ready","finalUrl":"https://x.test/","status":200}\n';
const done = (id: string, status: string, level = 'warning') =>
  `{"type":"done","outcome":{"id":"${id}","status":"${status}","findings":[{"level":"${level}","message":"m ${id}"}]}}\n`;
const end = '{"type":"end"}\n';

describe('collectScan', () => {
  it('collects the page and each check that finished, however the lines are split', async () => {
    const text =
      ready + done('a', 'warned') + done('b', 'failed', 'error') + end;
    const result = await scanner.collectScan(
      streamOf(text.slice(0, 40), text.slice(40)),
    );
    expect(result.status).toBe(200);
    expect(result.finalUrl).toBe('https://x.test/');
    expect(result.outcomes.map((o) => [o.id, o.status])).toEqual([
      ['a', 'warned'],
      ['b', 'failed'],
    ]);
  });

  it('keeps each outcome as the scanner sent it, with every field', async () => {
    const result = await scanner.collectScan(
      streamOf(
        ready,
        '{"type":"done","outcome":{"id":"a","status":"passed","findings":[],"name":"A","section":"seo"}}\n',
        end,
      ),
    );
    expect(result.raw).toEqual([
      { id: 'a', status: 'passed', findings: [], name: 'A', section: 'seo' },
    ]);
  });

  it('skips blank lines and lines it does not know', async () => {
    const result = await scanner.collectScan(
      streamOf(
        ready,
        '\n',
        '{"type":"progress","n":1}\n',
        done('a', 'passed'),
        end,
      ),
    );
    expect(result.outcomes).toHaveLength(1);
  });

  it('fails with the reason when the site could not be reached', async () => {
    await expect(
      scanner.collectScan(
        streamOf(
          '{"type":"unreachable","detail":"x.test did not answer."}\n',
          end,
        ),
      ),
    ).rejects.toThrow(new SiteUnreachableError('x.test did not answer.'));
  });

  it('fails when the stream stops before its last line', async () => {
    await expect(
      scanner.collectScan(streamOf(ready, done('a', 'passed'))),
    ).rejects.toThrow('stopped before it finished');
  });

  it('fails on a line that is not JSON', async () => {
    await expect(
      scanner.collectScan(streamOf(ready, 'oops\n', end)),
    ).rejects.toThrow('not JSON');
  });
});

describe('scanWith', () => {
  const answer = () =>
    new Response(streamOf(ready, done('a', 'passed'), end), { status: 200 });

  it('posts the address to the scanner and collects the answer', async () => {
    const seen: { url: string; body: string }[] = [];
    const result = await scanner.scanWith(async (request) => {
      seen.push({ url: request.url, body: await request.text() });
      return answer();
    }, 'https://x.test/');
    expect(seen).toEqual([
      {
        url: 'https://scanner.internal/run',
        body: '{"url":"https://x.test/"}',
      },
    ]);
    expect(result.outcomes).toHaveLength(1);
  });

  it('fails when the scanner does not answer', async () => {
    await expect(
      scanner.scanWith(
        async () => new Response('no', { status: 503 }),
        'https://x.test/',
      ),
    ).rejects.toThrow('did not answer');
  });
});

const suiteJob: SuiteJob = {
  installationId: 5,
  userId: 7,
  deployed: {
    environment: 'production',
    name: 'production',
    repo: 'acme/site',
    sha: 'abc',
    url: null,
  },
  appUrl: 'https://plumbline.test',
};

describe('keyOf', () => {
  it('names the work: the repository for a live site, the address for a preview', () => {
    expect(scanner.keyOf({ kind: 'deployment', ...suiteJob })).toBe(
      'deploy:acme/site',
    );
    expect(
      scanner.keyOf({
        kind: 'deployment',
        ...suiteJob,
        deployed: {
          ...suiteJob.deployed,
          environment: 'preview',
          name: 'preview',
          url: 'https://pr-1.site.test/',
        },
      }),
    ).toBe('preview:acme/site:https://pr-1.site.test/');
  });

  it('keeps a change of rules and a re-check apart from a deployment', () => {
    expect(
      scanner.keyOf({ kind: 'deployment', ...suiteJob, force: true }),
    ).toBe('config:acme/site');
    expect(
      scanner.keyOf({
        kind: 'recheck',
        userId: 7,
        host: 'a.test',
        repo: 'acme/site',
      }),
    ).toBe('site:7:a.test');
  });
});

describe('runJobThrough', () => {
  const job = { kind: 'deployment', ...suiteJob } as const;

  it('posts the job to the object of that name on the jobs path', async () => {
    const seen: { name: string; url: string; body: unknown }[] = [];
    let named = '';
    const namespace: ScannerNamespace = {
      idFromName: (name) => {
        named = name;
        return name;
      },
      get: () => ({
        fetch: async (request) => {
          seen.push({
            name: named,
            url: request.url,
            body: await request.json(),
          });
          return new Response(null, { status: 200 });
        },
      }),
    };
    await scanner.runJobThrough(namespace, 'deploy:acme/site#1', job);
    expect(seen).toEqual([
      {
        name: 'deploy:acme/site#1',
        url: `https://scanner.internal${JOBS_PATH}`,
        body: job,
      },
    ]);
  });

  it('fails when there is no namespace or the object did not run the job', async () => {
    await expect(scanner.runJobThrough(undefined, 'x', job)).rejects.toThrow(
      'not available',
    );
    const refusing: ScannerNamespace = {
      idFromName: (name) => name,
      get: () => ({ fetch: async () => new Response('no', { status: 500 }) }),
    };
    await expect(scanner.runJobThrough(refusing, 'x', job)).rejects.toThrow(
      'did not run the job (500): no',
    );
  });
});

/** A namespace whose scanner answers with `answer`, noting what it was asked. */
function namespaceOf(answer: () => Response, seen: Request[] = []) {
  return {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (request: Request) => {
        seen.push(request);
        return answer();
      },
    }),
  };
}

const PAGE = 'https://example.com/';

describe('run', () => {
  it('asks the scanner to run the address and returns its stream', async () => {
    const seen: Request[] = [];
    const response = await new ScansService(
      namespaceOf(() => new Response('{"type":"end"}\n'), seen),
      () => 0,
    ).run(PAGE);
    expect(response.headers.get('content-type')).toBe(NDJSON);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).toBe('{"type":"end"}\n');
    expect(seen).toHaveLength(1);
    expect(new URL(seen[0]?.url ?? '').pathname).toBe('/run');
    expect(await seen[0]?.json()).toEqual({ url: PAGE });
  });

  it('passes the caller’s signal on, so the scan stops when the caller goes', async () => {
    const seen: Request[] = [];
    const controller = new AbortController();
    await new ScansService(
      namespaceOf(() => new Response('x'), seen),
      () => 0,
    ).run(PAGE, controller.signal);
    controller.abort();
    expect(seen[0]?.signal.aborted).toBe(true);
  });

  it('throws when there is no scanner', async () => {
    await expect(
      new ScansService(undefined, () => 0).run(PAGE),
    ).rejects.toBeInstanceOf(ScannerError);
  });

  it.each([
    ['answers with an error', () => new Response('no', { status: 503 })],
    ['answers without a body', () => new Response(null, { status: 200 })],
  ])('throws when the scanner %s', async (_label, answer) => {
    await expect(
      new ScansService(namespaceOf(answer), () => 0).run(PAGE),
    ).rejects.toBeInstanceOf(ScannerError);
  });
});

describe('interactiveName', () => {
  it('spreads page scans over the shards, and stays inside them', () => {
    expect(new ScansService(undefined, () => 0).interactiveName()).toBe(
      'interactive-0',
    );
    expect(new ScansService(undefined, () => 0.999999).interactiveName()).toBe(
      `interactive-${INTERACTIVE_SHARDS - 1}`,
    );
  });
});

describe('available', () => {
  it('says whether there is a scanner to ask', () => {
    expect(new ScansService(undefined, () => 0).available).toBe(false);
    expect(
      new ScansService(
        namespaceOf(() => new Response('x')),
        () => 0,
      ).available,
    ).toBe(true);
  });
});

describe('ScansService', () => {
  it('has no scanner to run the checks in without the binding', async () => {
    const { scans } = testServices();
    expect(scans.available).toBe(false);
    await expect(scans.run('https://example.com/')).rejects.toThrow(
      'Scans are not available.',
    );
  });

  it('is built from its dependencies alone', () => {
    expect(ScansService.name).toBe('ScansService');
  });
});
