import { describe, expect, it } from '@jest/globals';

import { ReportCollector } from '@/lib/web/reports/collector';
import { captureLogs } from '../../../helpers/logs';

const sink = captureLogs();

const collector = new ReportCollector('/csp/reports');

const send = async (body: BodyInit, contentType = 'application/reports+json') =>
  collector.answer(
    new Request('https://app.test/csp/reports', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body,
    }),
  );

const report = JSON.stringify([
  {
    type: 'csp-violation',
    body: {
      documentURL: 'https://app.test/app',
      blockedURL: 'https://evil.test/x.js',
      effectiveDirective: 'script-src-elem',
    },
  },
]);

describe('ReportCollector.answer', () => {
  it('answers 204 and logs one structured line for a report', async () => {
    const res = await send(report);
    expect(res?.status).toBe(204);
    expect(res?.headers.get('cache-control')).toBe('no-store');
    expect(sink.args('log')).toHaveLength(1);
    expect(sink.args('log')[0]?.[0]).toBe('[csp-report]');
    expect(JSON.parse(String(sink.args('log')[0]?.[1]))).toMatchObject({
      page: '/app',
      blocked: 'https://evil.test',
      directive: 'script-src-elem',
    });
  });

  it('takes the older format as well', async () => {
    const res = await send(
      JSON.stringify({
        'csp-report': {
          'blocked-uri': 'inline',
          'violated-directive': 'script-src',
        },
      }),
      'application/csp-report',
    );
    expect(res?.status).toBe(204);
    expect(sink.args('log')).toHaveLength(1);
  });

  it('answers 204 and logs nothing for a report an extension caused', async () => {
    const res = await send(
      JSON.stringify([
        {
          type: 'csp-violation',
          body: { blockedURL: 'chrome-extension://abc/x.js' },
        },
      ]),
    );
    expect(res?.status).toBe(204);
    expect(sink.args('log')).toEqual([]);
  });

  it('answers 400 to text that is not JSON', async () => {
    const response = await send('{nope');
    expect(response?.status).toBe(400);
    expect(sink.args('log')).toEqual([]);
  });

  it('answers 413 to a body over 16 KiB, without logging it', async () => {
    const response = await send('x'.repeat(20_000));
    expect(response?.status).toBe(413);
    expect(sink.args('log')).toEqual([]);
  });

  it('leaves any other request to the app', async () => {
    expect(
      await collector.answer(
        new Request('https://app.test/csp/reports', { method: 'GET' }),
      ),
    ).toBeUndefined();
    expect(
      await collector.answer(
        new Request('https://app.test/elsewhere', {
          method: 'POST',
          body: '{}',
        }),
      ),
    ).toBeUndefined();
  });
});
