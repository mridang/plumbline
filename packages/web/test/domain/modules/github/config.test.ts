import { describe, expect, it } from '@jest/globals';

import { GitHubSettings } from '@/domain/modules/github';

const gitHubSettings = new GitHubSettings();

const ALL = {
  GITHUB_APP_ID: '1',
  GITHUB_APP_SLUG: 'plumbline',
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'secret',
  GITHUB_PRIVATE_KEY: 'key',
  GITHUB_WEBHOOK_SECRET: 'hook',
};

describe('readGitHubConfig', () => {
  it('reads the settings when every one is set', () => {
    expect(gitHubSettings.readGitHubConfig(ALL)).toEqual({
      appId: '1',
      slug: 'plumbline',
      clientId: 'id',
      clientSecret: 'secret',
      privateKey: 'key',
      webhookSecret: 'hook',
    });
  });

  it.each(Object.keys(ALL))('is null without %s', (name) => {
    const without = Object.fromEntries(
      Object.entries(ALL).filter(([key]) => key !== name),
    );
    expect(gitHubSettings.readGitHubConfig(without)).toBeNull();
    expect(gitHubSettings.readGitHubConfig({ ...ALL, [name]: '' })).toBeNull();
  });
});
