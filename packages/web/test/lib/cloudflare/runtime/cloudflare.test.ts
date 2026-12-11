import { afterEach, describe, expect, it } from '@jest/globals';
import { runtime } from '@/lib/cloudflare';

import { captureLogs } from '../../../helpers/logs';

import {
  d1Engine,
  installCloudflareContext,
} from '../../../helpers/db/d1-engine';

const logs = captureLogs();

describe('without a Cloudflare context (tests, scripts)', () => {
  it('reports the database as not bound instead of throwing', () => {
    expect(runtime.isDatabaseBound()).toBe(false);
  });

  it('throws when asked for the binding or the environment', () => {
    expect(() => runtime.db()).toThrow();
    expect(() => runtime.env()).toThrow();
  });

  it('lets background work run on its own', async () => {
    let done = false;
    runtime.runInBackground(
      Promise.resolve().then(() => {
        done = true;
        return done;
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(true);
  });

  it('logs background work that fails rather than letting it escape', async () => {
    runtime.runInBackground(Promise.reject(new Error('boom')));
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(logs.args('error')).toContainEqual([
      'background task failed',
      expect.any(Error),
    ]);
  });
});

describe('with a Cloudflare context', () => {
  let restore: (() => void) | null = null;

  afterEach(() => {
    restore?.();
    restore = null;
  });

  it("hands out the context's D1 binding and environment", () => {
    const { d1 } = d1Engine();
    restore = installCloudflareContext(d1, { SECRET: 'value' });
    expect(runtime.db()).toBe(d1);
    expect(runtime.env()).toMatchObject({ SECRET: 'value', DB: d1 });
    expect(runtime.isDatabaseBound()).toBe(true);
  });
});
