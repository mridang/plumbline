import { afterEach, describe, expect, it } from '@jest/globals';

import { ALLOWED_ORIGINS_SETTING, getEnvSafe } from '@/domain/mcp/env';

const key = Symbol.for('__cloudflare-context__');

// eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as Record<symbol, unknown>, which the values it was built from or the checks around it establish
const holder = globalThis as unknown as Record<symbol, unknown>;
const before = holder[key];

/** Run with this as the Worker's environment, the way the runtime provides it. */
function withEnv(env: Record<string, unknown>): void {
  holder[key] = { env, ctx: { waitUntil: () => undefined }, cf: {} };
}

afterEach(() => {
  holder[key] = before;
});

describe('ALLOWED_ORIGINS_SETTING', () => {
  it('is the name operators set', () => {
    expect(ALLOWED_ORIGINS_SETTING).toBe('MCP_ALLOWED_ORIGINS');
  });
});

describe('getEnvSafe', () => {
  it('reads a text setting from the environment', () => {
    withEnv({ MCP_ALLOWED_ORIGINS: 'app://x' });
    expect(getEnvSafe(ALLOWED_ORIGINS_SETTING)).toBe('app://x');
  });

  it('answers undefined for a setting that is not there or not text', () => {
    withEnv({ DB: {}, COUNT: 3 });
    expect(getEnvSafe(ALLOWED_ORIGINS_SETTING)).toBeUndefined();
    expect(getEnvSafe('COUNT')).toBeUndefined();
  });

  it('answers undefined, not an error, where there is no environment at all', () => {
    delete holder[key];
    expect(getEnvSafe(ALLOWED_ORIGINS_SETTING)).toBeUndefined();
  });
});
