import { describe, expect, it } from '@jest/globals';

import { SignInCallback } from '@/domain/modules/identity/sign-in';

const signInCallback = new SignInCallback();

describe('callbackRequest', () => {
  it('sends a Google callback to Better Auth’s Google callback, keeping the query', () => {
    const request = new Request(
      'https://plumbline.test/auth/callback?code=c1&state=s1',
    );
    expect(
      new URL(signInCallback.callbackRequest(request, 'google').url).pathname,
    ).toBe('/api/auth/callback/google');
    expect(
      new URL(signInCallback.callbackRequest(request, 'google').url).search,
    ).toBe('?code=c1&state=s1');
  });

  it('sends a GitHub callback to Better Auth’s GitHub callback, keeping the cookies', () => {
    const request = new Request(
      'https://plumbline.test/auth/github/callback?code=c2&state=s2',
      { headers: { cookie: 'better-auth.state=abc' } },
    );
    const rewritten = signInCallback.callbackRequest(request, 'github');
    expect(new URL(rewritten.url).pathname).toBe('/api/auth/callback/github');
    expect(rewritten.headers.get('cookie')).toBe('better-auth.state=abc');
  });
});
