import { describe, expect, it } from '@jest/globals';

import { double } from '../../../helpers/double';
import { testServices } from '../../../helpers/graph';
import type { User } from '@/domain/modules/identity';

const { account } = testServices().identity;

describe('afterDeleted', () => {
  it('has nothing more to do', () => {
    expect(() =>
      account.afterDeleted(
        double<User>({ id: 7, email: 'someone@example.com' }),
      ),
    ).not.toThrow();
  });
});

describe('userResource', () => {
  const person: User = {
    id: 7,
    email: 'ada@example.com',
    name: 'Ada',
    picture: 'https://pics.example/ada',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
  };

  it('shows who the person is and nothing internal', () => {
    expect(account.userResource(person)).toEqual({
      email: 'ada@example.com',
      name: 'Ada',
      picture: 'https://pics.example/ada',
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('leaves out a name and picture Google did not share', () => {
    expect(
      account.userResource({ ...person, name: null, picture: null }),
    ).toEqual({
      email: 'ada@example.com',
      created_at: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('mcpUrl', () => {
  it('puts the MCP path on the origin it is served from', () => {
    expect(account.mcpUrl('https://plumbline.example')).toBe(
      'https://plumbline.example/mcp',
    );
  });

  it('does not double the slash when the origin ends with one', () => {
    expect(account.mcpUrl('http://localhost:3737/')).toBe(
      'http://localhost:3737/mcp',
    );
  });
});

describe('connectedAppResource', () => {
  const stored = {
    id: 'k1',
    name: 'Claude',
    scopes: ['checks:read'],
    uri: 'https://claude.ai/about',
    logo: 'https://claude.ai/logo.png',
    connectedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  it('renames the members to the wire form', () => {
    expect(account.connectedAppResource(stored)).toEqual({
      id: 'k1',
      name: 'Claude',
      scopes: ['checks:read'],
      installs: 1,
      uri: 'https://claude.ai/about',
      domain: 'claude.ai',
      logo_uri: 'https://claude.ai/logo.png',
      connected_at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('leaves the address and domain out for an app that publishes none', () => {
    const resource = account.connectedAppResource({ ...stored, uri: null });
    expect(resource).not.toHaveProperty('uri');
    expect(resource).not.toHaveProperty('domain');
  });

  it('leaves logo_uri out for an app with no picture', () => {
    expect(
      account.connectedAppResource({ ...stored, logo: null }),
    ).not.toHaveProperty('logo_uri');
  });
});
