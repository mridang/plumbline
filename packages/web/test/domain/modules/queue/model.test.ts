import { describe, expect, it } from '@jest/globals';
import { ScanJobSchema } from '@/domain/modules/queue/model';

const deployment = {
  kind: 'deployment',
  installationId: 1,
  userId: 2,
  deployed: {
    environment: 'production',
    name: 'production',
    repo: 'owner/site',
    sha: null,
    url: null,
  },
};

describe('ScanJobSchema', () => {
  it('accepts a deployment job', () => {
    expect(ScanJobSchema.safeParse(deployment).success).toBe(true);
  });

  it('accepts a re-check job', () => {
    const recheck = { kind: 'recheck', userId: 2, host: 'a.test', repo: 'o/r' };
    expect(ScanJobSchema.safeParse(recheck).success).toBe(true);
  });

  it('refuses a job of an unknown kind', () => {
    expect(ScanJobSchema.safeParse({ kind: 'other' }).success).toBe(false);
  });

  it('refuses a deployment with an environment it does not know', () => {
    const bad = {
      ...deployment,
      deployed: { ...deployment.deployed, environment: 'staging' },
    };
    expect(ScanJobSchema.safeParse(bad).success).toBe(false);
  });
});
