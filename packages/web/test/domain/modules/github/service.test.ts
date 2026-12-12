import { describe, expect, it } from '@jest/globals';

import { testServices } from '../../../helpers/graph';

describe('GithubService', () => {
  const { github } = testServices();

  it('is not configured without the app’s settings', () => {
    expect(github.config).toBeNull();
  });

  it('makes the name of a repository from the parts of a path, or none', () => {
    expect(github.repoName('acme', 'site')).toBe('acme/site');
    expect(github.repoName('..', 'site')).toBeNull();
  });
});
