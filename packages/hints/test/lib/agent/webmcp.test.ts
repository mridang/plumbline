import { describe, expect, it } from '@jest/globals';
import { checkWebMcp, WEBMCP_SCRIPT } from '../../../src/lib/agent/webmcp.js';
import { fakeEnv } from './fake-env.js';

const MODEL_CONTEXT_READ = /const mc = document\.(\w+)/u;
const TOOLS_CALL = /const fn = mc\.(\w+)/u;
const QUERIED_SELECTOR = /querySelectorAll\('([^']+)'\)/u;

const withPage = (value: unknown) =>
  fakeEnv({}, { evaluate: async () => value });

describe('checkWebMcp', () => {
  it('passes with registered tools', async () => {
    const r = await checkWebMcp(withPage({ api: true, tools: 2, forms: 0 }));
    expect(r.passed).toBe(true);
  });
  it('passes with declarative form tools', async () => {
    const r = await checkWebMcp(withPage({ api: false, tools: 0, forms: 1 }));
    expect(r.passed).toBe(true);
  });
  it('fails when the API exists but no tool is registered', async () => {
    const r = await checkWebMcp(withPage({ api: true, tools: 0, forms: 0 }));
    expect(r.passed).toBe(false);
  });
  it('fails for an unexpected result', async () => {
    const r = await checkWebMcp(withPage('nope'));
    expect(r.passed).toBe(false);
  });
  it('fails without a browser', async () => {
    const r = await checkWebMcp(fakeEnv());
    expect(r.detail).toContain('No browser');
  });
  it('fails when evaluation throws', async () => {
    const env = fakeEnv(
      {},
      {
        evaluate: async () => {
          throw new Error('x');
        },
      },
    );
    const r = await checkWebMcp(env);
    expect(r.detail).toContain('could not be evaluated');
  });
  it('looks for modelContext and toolname forms', () => {
    // The script runs in a browser the tests do not have, so its source is
    // checked for the exact API and selector it reads.
    expect(MODEL_CONTEXT_READ.exec(WEBMCP_SCRIPT)?.[1]).toBe('modelContext');
    expect(TOOLS_CALL.exec(WEBMCP_SCRIPT)?.[1]).toBe('getTools');
    expect(QUERIED_SELECTOR.exec(WEBMCP_SCRIPT)?.[1]).toBe('form[toolname]');
  });
});
