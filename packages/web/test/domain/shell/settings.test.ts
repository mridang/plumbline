import { describe, expect, it } from '@jest/globals';

import { ModelError } from '@/lib/core';
import { GitHubSettings } from '@/domain/modules/client';
import { AppSettings, settingsOf } from '@/domain/shell/settings';

const gitHubSettings = new GitHubSettings();

const SCAN_SECRET_NAME = /SCAN_SECRET/u;

const FULL = {
  SESSION_SECRET: 'session',
  SCAN_SECRET: 'scan',
  GOOGLE_OAUTH_CLIENT_ID: 'google-id',
  GOOGLE_OAUTH_CLIENT_SECRET: 'google-secret',
  GITHUB_APP_ID: '1',
  GITHUB_APP_SLUG: 'plumbline',
  GITHUB_CLIENT_ID: 'gh-id',
  GITHUB_CLIENT_SECRET: 'gh-secret',
  GITHUB_PRIVATE_KEY: 'key',
  GITHUB_WEBHOOK_SECRET: 'hook',
  VAPID_PUBLIC_KEY: 'public',
  VAPID_PRIVATE_KEY: 'private',
  VAPID_SUBJECT: 'mailto:team@example.test',
};

describe('the app settings', () => {
  it('parses an empty environment, with every optional feature off', () => {
    const settings = settingsOf({});
    expect(settings).toBeInstanceOf(AppSettings);
    expect(settings.GITHUB_APP_ID).toBeUndefined();
    expect(gitHubSettings.readGitHubConfig(settings)).toBeNull();
  });

  it('parses a full environment and turns the GitHub feature on', () => {
    const settings = settingsOf(FULL);
    expect(settings.VAPID_SUBJECT).toBe('mailto:team@example.test');
    expect(gitHubSettings.readGitHubConfig(settings)?.slug).toBe('plumbline');
  });

  it('ignores bindings and test seams passed in the same object', () => {
    const withSeams = {
      ...FULL,
      DB: { prepare: () => undefined },
      fetcher: () => undefined,
    };
    const settings = settingsOf(withSeams);
    expect(settings.SESSION_SECRET).toBe('session');
    expect(Object.keys(settings)).not.toContain('DB');
  });

  it('refuses a setting that is present but not text, naming it', () => {
    const attempt = () => settingsOf({ SCAN_SECRET: 42 });
    expect(attempt).toThrow(ModelError);
    expect(attempt).toThrow(SCAN_SECRET_NAME);
  });
});
