import { describe, expect, it } from '@jest/globals';

import { EdgeRequestClassifier } from '@/domain/shell/http/edge-request-classifier';

const classifier = new EdgeRequestClassifier();

/**
 * The class of a request to `path`.
 *
 * @param path - the path
 * @param method - the method
 * @param headers - the headers
 * @returns the class
 */
function groupOf(path: string, method = 'GET', headers = {}) {
  return classifier.classify(
    new Request(`https://app.test${path}`, { method, headers }),
  );
}

describe('EdgeRequestClassifier', () => {
  it('counts an MCP call with a token apart from one without', () => {
    expect(groupOf('/mcp', 'POST', { authorization: 'Bearer t' })).toBe('mcp');
    expect(groupOf('/mcp', 'POST')).toBe('mcpAnonymous');
  });

  it('counts the OAuth endpoints and sign-in paths', () => {
    expect(groupOf('/api/auth/oauth2/token', 'POST')).toBe('token');
    expect(groupOf('/api/auth/oauth2/register', 'POST')).toBe('register');
    expect(groupOf('/oauth/authorize')).toBe('auth');
  });

  it('counts only POSTs that start or run a scan', () => {
    expect(groupOf('/api/scans', 'POST')).toBe('scan');
    expect(groupOf('/api/scans/abc/run', 'POST')).toBe('scan');
    expect(groupOf('/api/scans')).toBeUndefined();
  });
});
