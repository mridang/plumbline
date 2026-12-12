import { describe, expect, it } from '@jest/globals';

import {
  INTERACTIVE_SHARDS,
  NDJSON,
  ScannerClient,
  ScannerError,
} from '@/domain/modules/scans/scanner-client';

/** A namespace whose scanner answers with `answer`, noting what it was asked. */
function scanner(answer: () => Response, seen: Request[] = []) {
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
    const response = await new ScannerClient(
      scanner(() => new Response('{"type":"end"}\n'), seen),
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
    await new ScannerClient(
      scanner(() => new Response('x'), seen),
      () => 0,
    ).run(PAGE, controller.signal);
    controller.abort();
    expect(seen[0]?.signal.aborted).toBe(true);
  });

  it('throws when there is no scanner', async () => {
    await expect(
      new ScannerClient(undefined, () => 0).run(PAGE),
    ).rejects.toBeInstanceOf(ScannerError);
  });

  it.each([
    ['answers with an error', () => new Response('no', { status: 503 })],
    ['answers without a body', () => new Response(null, { status: 200 })],
  ])('throws when the scanner %s', async (_label, answer) => {
    await expect(
      new ScannerClient(scanner(answer), () => 0).run(PAGE),
    ).rejects.toBeInstanceOf(ScannerError);
  });
});

describe('interactiveName', () => {
  it('spreads page scans over the shards, and stays inside them', () => {
    expect(new ScannerClient(undefined, () => 0).interactiveName()).toBe(
      'interactive-0',
    );
    expect(new ScannerClient(undefined, () => 0.999999).interactiveName()).toBe(
      `interactive-${INTERACTIVE_SHARDS - 1}`,
    );
  });
});

describe('available', () => {
  it('says whether there is a scanner to ask', () => {
    expect(new ScannerClient(undefined, () => 0).available).toBe(false);
    expect(
      new ScannerClient(
        scanner(() => new Response('x')),
        () => 0,
      ).available,
    ).toBe(true);
  });
});
