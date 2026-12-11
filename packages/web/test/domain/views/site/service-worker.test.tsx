import { describe, expect, it } from '@jest/globals';

import {
  registerWhenLoaded,
  ServiceWorker,
} from '@/domain/views/site/service-worker';
import { WORKER_URL } from '@/domain/views/push/worker-url';
import { recorder } from '../../../helpers/recorder';

import { html } from '../../../helpers/render';
import type { WorkerEnvironment } from '@/domain/views/site/service-worker';

/** The `register` of a browser that takes every worker. */
const registerOf = () =>
  recorder(async (_script: string, _options: { scope: string }) => undefined);

/** A browser stand-in: production, with service workers, still loading. */
function browser(
  overrides: Partial<WorkerEnvironment> = {},
): WorkerEnvironment & { register: ReturnType<typeof registerOf> } {
  const register = registerOf();
  return {
    production: true,
    serviceWorker: { register },
    readyState: 'loading',
    onLoad: () => () => undefined,
    ...overrides,
    register,
  };
}

describe('ServiceWorker', () => {
  it('draws nothing: it only registers the worker once the page has loaded', () => {
    expect(html(<ServiceWorker />)).toBe('');
  });
});

describe('registerWhenLoaded', () => {
  it('registers at once when the page has already loaded', () => {
    const env = browser({ readyState: 'complete' });
    registerWhenLoaded(env);
    expect(env.register.calls).toEqual([[WORKER_URL, { scope: '/' }]]);
  });

  it('waits for the load event when the page is still loading', () => {
    const listeners: (() => void)[] = [];
    const env = browser({
      onLoad: (listener) => {
        listeners.push(listener);
        return () => undefined;
      },
    });
    registerWhenLoaded(env);
    expect(env.register.calls).toEqual([]);
    for (const listener of listeners) {
      listener();
    }
    expect(env.register.calls).toEqual([[WORKER_URL, { scope: '/' }]]);
  });

  it('hands back the way to stop waiting', () => {
    const stop = recorder(() => undefined);
    const cleanup = registerWhenLoaded(browser({ onLoad: () => stop }));
    expect(cleanup).toBe(stop);
    cleanup?.();
    expect(stop.calls).toHaveLength(1);
  });

  it('does nothing in development, where a worker would keep stale pages', () => {
    const env = browser({ production: false, readyState: 'complete' });
    expect(registerWhenLoaded(env)).toBeUndefined();
    expect(env.register.calls).toEqual([]);
  });

  it('does nothing in a browser without service workers', () => {
    const env = { ...browser({ readyState: 'complete' }) };
    delete env.serviceWorker;
    expect(registerWhenLoaded(env)).toBeUndefined();
    expect(env.register.calls).toEqual([]);
  });
});
