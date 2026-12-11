import { describe, expect, it } from '@jest/globals';

import { RepoName } from '@/domain/modules/github/repo-name';

const names = new RepoName();

describe('RepoName', () => {
  it('joins a GitHub owner and name, and refuses what cannot be one', () => {
    expect(names.of('acme', 'site.js')).toBe('acme/site.js');
    expect(names.of('', 'site')).toBeNull();
    expect(names.of('ac me', 'site')).toBeNull();
    expect(names.of('acme', '..')).toBeNull();
    expect(names.of('acme', 'a/b')).toBeNull();
    expect(names.of('-'.repeat(40), 'site')).toBeNull();
  });
});
