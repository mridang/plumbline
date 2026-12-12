import { describe, expect, it } from '@jest/globals';

import { testServices } from '../../../helpers/graph';

describe('GithubService', () => {
  const { github } = testServices();

  it('is not configured without the app’s settings', () => {
    expect(github.config).toBeNull();
    expect(github.webhookSecret).toBeUndefined();
  });

  it('makes the name of a repository from the parts of a path, or none', () => {
    expect(github.repoName('acme', 'site')).toBe('acme/site');
    expect(github.repoName('..', 'site')).toBeNull();
  });

  it('knows a package registry is never the site of a repository', () => {
    expect(github.isRegistryHost('www.npmjs.com')).toBe(true);
    expect(github.isRegistryHost('example.com')).toBe(false);
  });
});
