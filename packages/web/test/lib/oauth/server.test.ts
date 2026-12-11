import { describe, expect, it } from '@jest/globals';
import { databases } from '@/lib/cloudflare';
import { createAuth, mcpOptions } from '@/lib/oauth/server';
import { d1Engine } from '../../helpers/db/d1-engine';
import type { OAuthConfig } from '@/lib/oauth/config';

/** A configuration with nothing optional set, so each test changes one thing. */
function configFor(
  overrides: Partial<OAuthConfig> = {},
): Readonly<OAuthConfig> {
  const { d1 } = d1Engine();
  return {
    name: 'Test',
    baseUrl: 'https://app.example',
    secret: 'test-secret-test-secret-test-secret',
    database: databases.create(d1, {}),
    schema: {},
    providers: {},
    trustedProviders: [],
    scopes: ['notes:read'],
    resource: 'https://app.example/mcp',
    pages: { login: '/login', consent: '/oauth/consent' },
    clientMetadata: {
      fetchResource: async () => new Response(null, { status: 404 }),
      profile: 'mcp-2026-07-28',
    },
    userFields: {},
    ...overrides,
  };
}

describe('mcpOptions', () => {
  it('leaves dynamic client registration off by default', () => {
    expect(mcpOptions(configFor()).allowDynamicClientRegistration).toBe(false);
  });

  it('turns dynamic client registration on when the app asks for it', () => {
    const options = mcpOptions(configFor({ dynamicClientRegistration: true }));
    expect(options.allowDynamicClientRegistration).toBe(true);
  });

  it('passes the pages, resource and scopes through unchanged', () => {
    const options = mcpOptions(configFor());
    expect(options).toMatchObject({
      loginPage: '/login',
      consentPage: '/oauth/consent',
      resource: 'https://app.example/mcp',
      scopes: ['notes:read'],
    });
  });
});

describe('createAuth', () => {
  it('keeps Better Auth default base path when none is given', () => {
    expect(createAuth(configFor()).options.basePath).toBeUndefined();
  });

  it('serves Better Auth under the base path the app gives', () => {
    expect(
      createAuth(configFor({ basePath: '/custom/auth' })).options.basePath,
    ).toBe('/custom/auth');
  });
});
