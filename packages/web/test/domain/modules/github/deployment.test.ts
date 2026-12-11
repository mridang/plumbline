import { describe, expect, it } from '@jest/globals';
import { services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { HTTP_SCHEME } from '../../../helpers/data.js';

const classifier = services(
  createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
).github;

describe('classifyDeployment', () => {
  const status = (
    state: string,
    environment: string,
    more: Record<string, unknown> = {},
  ) => ({
    deployment_status: { state, environment, ...more },
    deployment: { sha: 'abc' },
    repository: { full_name: 'acme/site' },
  });

  it('calls a successful deployment of the live site production', () => {
    expect(
      classifier.classifyDeployment(status('success', 'Production')),
    ).toEqual({
      environment: 'production',
      name: 'Production',
      repo: 'acme/site',
      sha: 'abc',
      url: null,
    });
  });

  it.each(['pending', 'failure', 'in_progress'])(
    'ignores state %s',
    (state) => {
      expect(
        classifier.classifyDeployment(status(state, 'Production')),
      ).toBeNull();
    },
  );

  it.each([
    'Preview',
    'staging',
    'dev',
    'Review App',
    'pr-12',
    'pull-request-12',
    'pull request 3',
  ])('calls the %s environment a preview', (env) => {
    expect(
      classifier.classifyDeployment(status('success', env))?.environment,
    ).toBe('preview');
  });

  it('calls a short-lived deployment a preview whatever it is named', () => {
    expect(
      classifier.classifyDeployment({
        ...status('success', 'branch-x'),
        deployment: { sha: 'abc', transient_environment: true },
      })?.environment,
    ).toBe('preview');
  });

  it('does not take a name that merely contains pr for a preview', () => {
    expect(
      classifier.classifyDeployment(status('success', 'Production-Europe'))
        ?.environment,
    ).toBe('production');
  });

  it('reads the address the deployment is reachable at, only when it is https', () => {
    expect(
      classifier.classifyDeployment(
        status('success', 'Preview', {
          environment_url: 'https://pr-3.site.test/',
        }),
      )?.url,
    ).toBe('https://pr-3.site.test/');
    expect(
      classifier.classifyDeployment(
        status('success', 'Preview', {
          environment_url: `${HTTP_SCHEME}plain.test/`,
        }),
      )?.url,
    ).toBeNull();
    expect(
      classifier.classifyDeployment(
        status('success', 'Preview', { environment_url: 'not a url' }),
      )?.url,
    ).toBeNull();
  });

  it('never takes the target_url for the address: it is where the log is, not the site', () => {
    expect(
      classifier.classifyDeployment(
        status('success', 'Production', {
          target_url: 'https://t.site.test/',
        }),
      )?.url,
    ).toBeNull();
    expect(
      classifier.classifyDeployment(
        status('success', 'Production', {
          environment_url: '',
          target_url: 'https://github.com/acme/site/actions/runs/1/job/2',
        }),
      )?.url,
    ).toBeNull();
  });

  it('does not take an address on GitHub or a registry for the site', () => {
    expect(
      classifier.classifyDeployment(
        status('success', 'Production', {
          environment_url: 'https://github.com/acme/site/actions/runs/1',
        }),
      )?.url,
    ).toBeNull();
    expect(
      classifier.classifyDeployment(
        status('success', 'Production', {
          environment_url: 'https://www.npmjs.com/package/x',
        }),
      )?.url,
    ).toBeNull();
  });

  it.each(['production', 'prd_foo', 'micro_svc'])(
    'keeps the name of the environment, %s, whatever it is called',
    (environment) => {
      expect(
        classifier.classifyDeployment(status('success', environment)),
      ).toMatchObject({
        environment: 'production',
        name: environment,
      });
    },
  );

  it('ignores a delivery with no repository', () => {
    expect(
      classifier.classifyDeployment({
        deployment_status: { state: 'success' },
      }),
    ).toBeNull();
  });

  it('takes the environment from the deployment when the status has none', () => {
    expect(
      classifier.classifyDeployment({
        deployment_status: { state: 'success' },
        deployment: { environment: 'preview' },
        repository: { full_name: 'acme/site' },
      })?.environment,
    ).toBe('preview');
  });
});
