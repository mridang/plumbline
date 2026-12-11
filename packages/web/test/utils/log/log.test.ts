import { afterEach, describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { installFakeTracing } from '../../helpers/tracing';

import { captureLogs } from '../../helpers/logs';

const tracing = installFakeTracing();
const logs = captureLogs();
const { errorMessage, logError, logInfo, logWarn } =
  await import('@/utils/log/log');

/** Parses the first line the spy captured, asserting that one was emitted. */
function firstLine(spy: readonly (readonly unknown[])[]): string {
  const line: unknown = spy[0]?.[0];
  expect(typeof line).toBe('string');
  return String(line);
}

function firstRecord(
  spy: readonly (readonly unknown[])[],
): Record<string, unknown> {
  return z.record(z.string(), z.unknown()).parse(JSON.parse(firstLine(spy)));
}

afterEach(() => {
  tracing.reset();
});

describe('error context', () => {
  it('logError records the event name, and nothing else, on the active span', async () => {
    logError({ event: 'auth.callback.failed', error: 'secret-ish text' });
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    expect(tracing.exceptions).toEqual([
      { name: 'LoggedError', message: 'auth.callback.failed' },
    ]);
  });

  it('logWarn and logInfo record nothing', async () => {
    logWarn({ event: 'a' });
    logInfo({ event: 'b' });
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    expect(tracing.exceptions).toEqual([]);
  });
});

describe('structured logging', () => {
  it('logInfo emits exactly one JSON line to console.log', () => {
    const log = () => logs.args('log');
    const err = () => logs.args('error');

    logInfo({ event: 'torrent.lookup', status: 'ok' });

    expect(log()).toHaveLength(1);
    expect(err()).toEqual([]);

    const line = firstLine(log());
    expect(line.includes('\n')).toBe(false);

    const parsed = firstRecord(log());
    expect(parsed['level']).toBe('info');
    expect(parsed['event']).toBe('torrent.lookup');
    expect(parsed['status']).toBe('ok');
    expect(typeof parsed['ts']).toBe('string');
    expect(Number.isNaN(Date.parse(String(parsed['ts'])))).toBe(false);
  });

  it('logWarn emits one warn-level line to console.error', () => {
    const log = () => logs.args('log');
    const err = () => logs.args('error');

    logWarn({ event: 'torrent.lookup' });

    expect(log()).toEqual([]);
    expect(err()).toHaveLength(1);

    const parsed = firstRecord(err());
    expect(parsed['level']).toBe('warn');
    expect(parsed['event']).toBe('torrent.lookup');
    expect(typeof parsed['ts']).toBe('string');
  });

  it('logError emits one error-level line to console.error', () => {
    const log = () => logs.args('log');
    const err = () => logs.args('error');

    logError({ event: 'torrent.lookup' });

    expect(log()).toEqual([]);
    expect(err()).toHaveLength(1);

    const parsed = firstRecord(err());
    expect(parsed['level']).toBe('error');
  });

  it('preserves extra fields verbatim', () => {
    const log = () => logs.args('log');

    logInfo({ event: 'x', count: 3, nested: { a: 1 } });

    const parsed = firstRecord(log());
    expect(parsed['count']).toBe(3);
    expect(parsed['nested']).toEqual({ a: 1 });
  });
});

describe('errorMessage', () => {
  it('gives the message of an Error and the text of anything else', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('plain')).toBe('plain');
    expect(errorMessage(42)).toBe('42');
  });
});
