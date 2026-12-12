import { describe, expect, it } from '@jest/globals';
import { GithubApiClient, GitHubSettings } from '@/domain/modules/client';
import { FindingDiffer, PreviewBaseline } from '@/domain/modules/findings';
import { CheckResults, SuiteRunBuilder } from '@/domain/modules/outcomes';
import { CheckSites } from '@/domain/workflows/check-sites';
import { CheckPreview } from '@/domain/workflows/check-preview';
import { PublishCheckIssues } from '@/domain/workflows/publish-check-issue';
import { SuiteConfig } from '@/domain/modules/config';
import { SiteAddressParser } from '@/domain/modules/addresses';
import { GlobMatcher } from '@/domain/modules/globs';
import { RuleEngine } from '@/domain/modules/levels';
import {
  DeploymentRulesReader,
  RepoConfigLoader,
} from '@/domain/modules/loader';
import { PlanLimits } from '@/domain/modules/limits';
import { RunDispatcher } from '@/domain/modules/dispatching';
import { RunReportWriter } from '@/domain/modules/wording';
import { CheckRunPublisher } from '@/domain/modules/checkruns';
import { GitHubCalls, IssueCloser } from '@/domain/modules/closing';
import {
  IssueOrigin,
  IssueSignature,
  MAX_NEW_ISSUES,
  SuitePublisher,
} from '@/domain/modules/publishing';
import { CheckSyncer } from '@/domain/modules/tracking';
import { Services, services } from '@/domain/services';
import { createDatabase } from '@/domain/db';

import { CHECKS } from '@/domain/modules/checks';

import { HandleDeployment } from '@/domain/workflows/handle-deployment';

import { RULE_SETS, configCatalogue } from '../../helpers/config';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { GITHUB_ENV } from '../../helpers/github';
import { captureLogs } from '../../helpers/logs';
import { graphOf } from '../../helpers/graph';
import { checkLookup } from '../../helpers/suite-parts';
import type { RunDeps } from '@/domain/workflows/check-sites';
import type { SuiteRun } from '@/domain/modules/outcomes';
import type { Deployment } from '@/domain/modules/detector';
import type { GitHubConfig } from '@/domain/modules/client';

const gitHubSettings = new GitHubSettings();

const logs = captureLogs();

/** Shared collator for locale-aware ordering. */
const collator = new Intl.Collator();

/** Matches a contents API path with its ref query. */
const CONTENTS_REQUEST_PATH = /\/contents\/([^?]+)\?ref=(.+)$/u;

/** Matches the issue title format. */
const ISSUE_TITLE = /^\[Plumbline\] .+ on site\.test$/u;
/** Matches a run report link. */
const RUN_REPORT_LINK = /^https:\/\/plumbline\.test\/r\/[0-9a-f-]{36}$/u;

const config = gitHubSettings.readGitHubConfig(GITHUB_ENV)!;

/** A check of the advanced rules that the recommended rules (the live site's) leave out. */
const ONLY_ADVANCED = Object.keys(RULE_SETS['plumbline:advanced']!).find(
  (id) => !(id in RULE_SETS['plumbline:recommended']!),
)!;

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

/**
 * A GitHub that records its requests. \`files\` are the repository's files by
 * name (a number is the status to answer with instead); anything else about a
 * file is a 404. \`fail\` makes the requests whose address contains it answer
 * with that status.
 */
function github(
  files: Record<string, string | number> = {},
  fail: Record<string, number> = {},
) {
  const calls: Call[] = [];
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const path = String(input).replace('https://api.github.com', '');
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path,

      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
      body: JSON.parse(
        typeof init?.body === 'string' ? init.body : '{}',
      ) as Record<string, unknown>,
    });
    const failing = Object.keys(fail).find((part) => path.includes(part));
    if (failing) {
      return new Response('no', { status: fail[failing] });
    }
    if (path.endsWith('/access_tokens')) {
      return Response.json({ token: 'ghs_1' });
    }
    const file = CONTENTS_REQUEST_PATH.exec(path);
    if (file) {
      const content = files[decodeURIComponent(file[1]!)];
      return typeof content === 'string'
        ? new Response(content)
        : new Response('no', { status: content ?? 404 });
    }
    if (path.endsWith('/check-runs')) {
      return Response.json({ id: 1 });
    }
    return Response.json({ number: 21, state: 'open' });
  }) as typeof fetch;
  return { fetcher, calls };
}

/** A run that found an error in the rule \`id\`. */
const failing =
  (id = 'seo-viewport', severity: 'error' | 'warning' = 'error') =>
  async (): Promise<SuiteRun> => ({
    url: 'https://site.test/',
    status: 200,
    hash: 'h',
    checks: [{ id, findings: [{ severity, message: 'it is wrong' }] }],
    skipped: [],
  });

const live: Deployment = {
  environment: 'production',
  name: 'production',
  repo: 'acme/site',
  sha: 'abc1234',
  url: null,
};
const preview: Deployment = {
  environment: 'preview',
  name: 'preview',
  repo: 'acme/site',
  sha: 'abc1234',
  url: 'https://pr-3.site.test/',
};

const setup = async () => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  await domainRows(db).addDomain(7, 'site.test', 'acme/site');
  return db;
};

/** The handler over the real services of `db`, talking to GitHub through `fetcher`. */
const handlerOf = (
  db: ReturnType<typeof createDatabase>,
  cfg: GitHubConfig,
  fetcher: typeof fetch = fetch,
) => {
  const graph = new Services(db, {});
  const repos = {
    suite: graph.issues.state,
    runs: graph.reports.history,
    domains: graph.domains.repository,
    deployGaps: graph.repositories.deployGaps,
    disabled: graph.repositories.disabled,
    previewReports: graph.previews,
  };
  const api = new GithubApiClient(cfg, fetcher);
  const globs = new GlobMatcher();
  const differ = new FindingDiffer();
  const rules = new RuleEngine(configCatalogue);
  const baseline = new PreviewBaseline(globs);
  const addresses = new SiteAddressParser(graph.domains, graph.detector);
  const suiteConfig = new SuiteConfig(addresses, configCatalogue);
  const writer = new RunReportWriter(baseline, checkLookup);
  const errors = new GitHubCalls();
  const origins = new IssueOrigin();
  const fingerprint = new IssueSignature();
  const publisher = new SuitePublisher(
    repos.suite,
    writer,
    checkLookup,
    new IssueCloser(repos.suite, writer, errors, origins),
    new CheckSyncer(repos.suite, writer, errors, fingerprint),
    errors,
    origins,
    fingerprint,
  );
  const dispatcher = new RunDispatcher(writer);
  return new HandleDeployment({
    deployGaps: repos.deployGaps,
    disabled: repos.disabled,
    github: { installationClient: async (id) => api.installationClient(id) },
    reconciler: graph.sites,
    rulesReader: new DeploymentRulesReader(
      suiteConfig,
      new RepoConfigLoader(suiteConfig),
    ),
    publisher,
    globs,
    addresses,
    checkSites: new CheckSites(
      repos.runs,
      repos.domains,
      new SuiteRunBuilder(graph.intake, new CheckResults()),
      suiteConfig,
      rules,
      differ,
      writer,
      new PlanLimits(),
    ),
    publishCheckIssues: new PublishCheckIssues({
      domains: repos.domains,
      publisher,
      dispatcher,
    }),
    checkPreview: new CheckPreview({
      runs: repos.runs,
      domains: repos.domains,
      previewReports: repos.previewReports,
      domainsService: graph.domains,
      checkRuns: new CheckRunPublisher(writer),
      dispatcher,
      rules,
      baseline,
      differ,
    }),
  });
};

/** Runs a deployment without the pause between writes to GitHub. */
const deploy = async (
  db: ReturnType<typeof createDatabase>,
  cfg: GitHubConfig,
  installation: number,
  user: number,
  deployed: Deployment,
  deps: RunDeps & { readonly fetcher?: typeof fetch } = {},
) => {
  const { fetcher, ...rest } = deps;
  return handlerOf(db, cfg, fetcher).run(installation, user, deployed, {
    pause: async () => undefined,
    ...rest,
  });
};

const paths = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path}`);

/** The domains of a database of a test. */
const domainRows = (db: Parameters<typeof graphOf>[0]) =>
  graphOf(db).domains.repository;

/** The deployments of `acme/site` that named no address. */
const gapsOf = async (db: Parameters<typeof graphOf>[0]) =>
  graphOf(db).repositories.deployGaps.listGaps('acme/site');

describe('HandleDeployment of the live site', () => {
  it('checks the site under the recommended rules and opens an issue for its errors', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(paths(calls)).toEqual([
      'POST /app/installations/5/access_tokens',
      'GET /repos/acme/site/contents/plumbline.yaml?ref=abc1234',
      'GET /repos/acme/site/contents/plumbline.yml?ref=abc1234',
      'GET /repos/acme/site/contents/plumbline.json?ref=abc1234',
      'POST /repos/acme/site/issues',
    ]);
    expect(calls[4]?.body['title']).toMatch(ISSUE_TITLE);
    expect(String(calls[4]?.body['body'])).toContain(
      '`plumbline:recommended` rules were used',
    );
    expect(
      await services(db).issues.state.issueOf(
        'acme/site',
        'site.test',
        'seo-viewport',
      ),
    ).toMatchObject({
      number: 21,
      state: 'open',
    });
    const runs = await services(db).reports.history.latestRuns(7, 'site.test');
    expect(runs[0]?.findings).toHaveLength(1);
  });

  it('applies the rules of the repository file, and says where they came from', async () => {
    const db = await setup();
    const { fetcher, calls } = github({
      'plumbline.yaml':
        'rules:\n  seo-viewport: off\n  seo-links: error\n  dnssec-valid: error\n',
    });
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: async () => ({
        url: 'https://site.test/',
        status: 200,
        hash: 'h',
        checks: [
          {
            id: 'seo-viewport',
            findings: [{ severity: 'error', message: 'viewport' }],
          },
          {
            id: 'seo-links',
            findings: [{ severity: 'hint', message: 'links' }],
          },
          {
            id: 'dnssec-valid',
            findings: [{ severity: 'warning', message: 'not signed' }],
          },
        ],
        skipped: [],
      }),
    });
    const issues = calls.filter(
      (c) => c.method === 'POST' && c.path.endsWith('/issues'),
    );
    // One issue for each check the rules ask for; the one they turned off has none.
    expect(issues.map((c) => String(c.body['body']).split('\n', 1)[0])).toEqual(
      [
        '<!-- plumbline:site.test:seo-links -->',
        '<!-- plumbline:site.test:dnssec-valid -->',
      ],
    );
    const [links, dns] = issues.map((c) => String(c.body['body']));
    expect(links).toContain('**error**: links');
    expect(links).toContain('Rules from `plumbline.yaml`.');
    // A check the server could not run before (DNS) now counts like any other.
    expect(dns).toContain('**error**: not signed');
    expect(
      issues.some((c) => String(c.body['body']).includes('viewport')),
    ).toBe(false);
  });

  it('opens no issue when the file says issues are off', async () => {
    const db = await setup();
    const { fetcher, calls } = github({ 'plumbline.yaml': 'issues: off\n' });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(calls.some((c) => c.path.endsWith('/issues'))).toBe(false);
    const runs = await services(db).reports.history.latestRuns(7, 'site.test');
    expect(runs[0]?.findings).toHaveLength(1);
  });

  it('reports the mistakes in the file on the issue', async () => {
    const db = await setup();
    const { fetcher, calls } = github({
      'plumbline.yaml': 'rules:\n  nope: error\n',
    });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    const issue = calls.find((c) => c.path.endsWith('/issues'));
    expect(String(issue?.body['body'])).toContain(
      'Unknown rule "nope" in plumbline.yaml.',
    );
  });

  it('uses the default rules, and says so, when the file cannot be read', async () => {
    const db = await setup();
    const { fetcher, calls } = github({ 'plumbline.yaml': 500 });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    const issue = calls.find((c) => c.path.endsWith('/issues'));
    expect(String(issue?.body['body'])).toContain(
      'could not be read from GitHub',
    );
  });

  it('still checks the site, and opens no issue, when GitHub will not give a token', async () => {
    const db = await setup();
    const { fetcher, calls } = github({}, { '/access_tokens': 401 });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(paths(calls)).toEqual(['POST /app/installations/5/access_tokens']);
    expect(logs.args('error')).not.toEqual([]);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toHaveLength(1);
  });
});

describe('HandleDeployment of the live site, later deployments', () => {
  it('says nothing about a site whose page and rules have not changed', async () => {
    const db = await setup();
    const first = github();
    await deploy(db, config, 5, 7, live, {
      fetcher: first.fetcher,
      run: failing(),
    });
    const second = github();
    await deploy(db, config, 5, 7, live, {
      fetcher: second.fetcher,
      now: () => new Date(Date.now() + 3_600_000),
      run: failing(),
    });
    expect(second.calls.some((c) => c.path.includes('/issues'))).toBe(false);
  });

  it('closes the issue when a later deployment has fixed the problems', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    const later = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'fix5678' },
      {
        fetcher: later.fetcher,
        now: () => new Date(Date.now() + 3_600_000),
        run: async () => ({
          url: 'https://site.test/',
          status: 200,
          hash: 'fixed',
          checks: [],
          skipped: [],
        }),
      },
    );
    expect(later.calls.find((c) => c.method === 'PATCH')).toMatchObject({
      path: '/repos/acme/site/issues/21',
      body: { state: 'closed' },
    });
    expect(later.calls.at(-1)?.path).toBe(
      '/repos/acme/site/issues/21/comments',
    );
    const issueRow = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      'seo-viewport',
    );
    expect(issueRow?.state).toBe('fixed');
  });

  it('opens the issue again for a site that looks the same when a person deleted it', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    await services(db).issues.state.forgetIssue('acme/site', 21);
    const later = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'fix5678' },
      {
        fetcher: later.fetcher,
        now: () => new Date(Date.now() + 3_600_000),
        run: failing(),
      },
    );
    expect(
      later.calls.filter(
        (c) => c.method === 'POST' && c.path.endsWith('/issues'),
      ),
    ).toHaveLength(1);
  });

  it('looks up the pull request once for all the sites it closes issues for', async () => {
    const db = await setup();
    await domainRows(db).addDomain(7, 'other.test', 'acme/site');
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    const later = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'fix5678' },
      {
        fetcher: later.fetcher,
        now: () => new Date(Date.now() + 3_600_000),
        run: async () => ({
          url: 'https://site.test/',
          status: 200,
          hash: 'fixed',
          checks: [],
          skipped: [],
        }),
      },
    );
    expect(later.calls.filter((c) => c.path.endsWith('/pulls'))).toHaveLength(
      1,
    );
    expect(later.calls.filter((c) => c.method === 'PATCH')).toHaveLength(2);
  });

  it('logs a failure to update the issue and does not throw', async () => {
    const db = await setup();
    const { fetcher } = github({}, { '/issues': 403 });
    await expect(
      deploy(db, config, 5, 7, live, { fetcher, run: failing() }),
    ).resolves.toBeUndefined();
    expect(logs.args('error')).toContainEqual([
      'issue sync failed',
      'acme/site',
      'site.test',
      expect.anything(),
    ]);
  });
});

describe('HandleDeployment of a repository whose checks are off', () => {
  it('checks nothing, stores nothing and calls GitHub for nothing', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepo(7, 'acme/site');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    await deploy(db, config, 5, 7, preview, { fetcher, run: failing() });
    expect(calls).toEqual([]);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toEqual([]);
    expect(
      await services(db).issues.state.issueOf(
        'acme/site',
        'site.test',
        'seo-viewport',
      ),
    ).toBeUndefined();
  });
});

describe('HandleDeployment of a repository whose plumbline.yaml turns checks off', () => {
  const off = { 'plumbline.yaml': 'enabled: false\n' };

  it('checks nothing, remembers the flag and closes the open issues saying the file did it', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    let runs = 0;
    const next = github(off);
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'off0001' },
      {
        fetcher: next.fetcher,
        run: async () => {
          runs += 1;
          return failing()();
        },
      },
    );
    expect(runs).toBe(0);
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(true);
    expect(next.calls.find((c) => c.method === 'PATCH')).toMatchObject({
      path: '/repos/acme/site/issues/21',
      body: { state: 'closed', state_reason: 'not_planned' },
    });
    const note = next.calls.find((c) => c.path.endsWith('/comments'));
    expect(String(note?.body['body'])).toContain(
      'turned off in `plumbline.yaml`',
    );
    const issueRow = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      'seo-viewport',
    );
    expect(issueRow?.state).toBe('fixed');
  });

  it('closes the issues once: a second push of the same file writes nothing more', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    await deploy(db, config, 5, 7, live, {
      fetcher: github(off).fetcher,
      run: failing(),
      force: true,
    });
    const again = github(off);
    await deploy(db, config, 5, 7, live, {
      fetcher: again.fetcher,
      run: failing(),
      force: true,
    });
    expect(again.calls.filter((c) => c.method !== 'GET')).toHaveLength(1);
  });

  it('does not check a later deployment, and does not even read the file', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepoByFile('acme/site');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    await deploy(db, config, 5, 7, preview, { fetcher, run: failing() });
    expect(calls).toEqual([]);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toEqual([]);
  });

  it('does not check a preview of a branch whose file turns checks off, and remembers nothing', async () => {
    const db = await setup();
    const { fetcher } = github(off);
    let runs = 0;
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: async () => {
        runs += 1;
        return failing()();
      },
    });
    expect(runs).toBe(0);
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(false);
  });

  it('resumes with the push that sets enabled: true, and checks the site then', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepoByFile('acme/site');
    const { fetcher } = github({ 'plumbline.yaml': 'enabled: true\n' });
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: failing(),
      force: true,
    });
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(false);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toHaveLength(1);
  });

  it('resumes when the key is removed from the file, or the file is gone', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepoByFile('acme/site');
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
      force: true,
    });
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(false);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toHaveLength(1);
  });

  it('stays off, and writes nothing, when a push of the file still says false', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepoByFile('acme/site');
    const { fetcher, calls } = github(off);
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: failing(),
      force: true,
    });
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(true);
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(1);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toEqual([]);
  });

  it('stays off when the file cannot be read, so a GitHub failure does not resume checks', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepoByFile('acme/site');
    const { fetcher } = github({ 'plumbline.yaml': 500 });
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: failing(),
      force: true,
    });
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(true);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toEqual([]);
  });

  it('is not turned off by a file whose enabled is not a boolean', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github({ 'plumbline.yaml': 'enabled: "no"\n' }).fetcher,
      run: failing(),
    });
    expect(
      await services(db).repositories.disabled.isRepoFileDisabled('acme/site'),
    ).toBe(false);
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toHaveLength(1);
  });

  it('stays off when the switch is also off, whatever the file says', async () => {
    const db = await setup();
    await services(db).repositories.disabled.disableRepo(7, 'acme/site');
    const { fetcher, calls } = github({ 'plumbline.yaml': 'enabled: true\n' });
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: failing(),
      force: true,
    });
    expect(calls).toEqual([]);
  });
});

describe('HandleDeployment, the life of the issues', () => {
  const later = (sha: string) => ({
    now: () => new Date(Date.now() + 3_600_000),
    sha,
  });

  it('closes the issue of a check the repository then turns off, and says the rules did it', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    const next = github({ 'plumbline.yaml': 'rules:\n  seo-viewport: off\n' });
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'rules99' },
      { fetcher: next.fetcher, now: later('').now, run: failing() },
    );
    expect(next.calls.find((c) => c.method === 'PATCH')).toMatchObject({
      path: '/repos/acme/site/issues/21',
      body: { state: 'closed', state_reason: 'not_planned' },
    });
    const note = next.calls.find((c) => c.path.endsWith('/comments'));
    const noteBody = String(note?.body['body']);
    expect(noteBody).toContain('turned off by the rules');
    expect(noteBody).toContain(
      '[`plumbline.yaml`](https://github.com/acme/site/blob/rules99/plumbline.yaml)',
    );
    const issueRow = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      'seo-viewport',
    );
    expect(issueRow?.state).toBe('fixed');
  });

  it('closes the issues of a site the repository no longer deploys', async () => {
    const db = await setup();
    const other = await domainRows(db).addDomain(7, 'other.test', 'acme/site');
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    const otherRow = await services(db).issues.state.issueOf(
      'acme/site',
      'other.test',
      'seo-viewport',
    );
    expect(otherRow?.state).toBe('open');
    await domainRows(db).deleteDomain(7, other.domain.id);
    const next = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, sha: 'drop456' },
      { fetcher: next.fetcher, now: later('').now, run: failing() },
    );
    const otherFixed = await services(db).issues.state.issueOf(
      'acme/site',
      'other.test',
      'seo-viewport',
    );
    expect(otherFixed?.state).toBe('fixed');
    const siteRow = await services(db).issues.state.issueOf(
      'acme/site',
      'site.test',
      'seo-viewport',
    );
    expect(siteRow?.state).toBe('open');
    expect(
      next.calls.find((c) => c.path.endsWith('/comments'))?.body['body'],
    ).toContain('other.test is no longer deployed from this repository');
  });

  it('opens an issue for each check on each site of a monorepo', async () => {
    const db = await setup();
    await domainRows(db).addDomain(7, 'other.test', 'acme/site');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    const opened = calls.filter(
      (c) => c.method === 'POST' && c.path.endsWith('/issues'),
    );
    expect(
      opened
        .map((c) => String(c.body['body']).split('\n', 1)[0])
        .toSorted((a, b) => collator.compare(String(a), String(b))),
    ).toEqual([
      '<!-- plumbline:other.test:seo-viewport -->',
      '<!-- plumbline:site.test:seo-viewport -->',
    ]);
  });

  it('opens a few issues on a first run with many problems, and says more will follow', async () => {
    const db = await setup();
    const ids = CHECKS.slice(0, MAX_NEW_ISSUES + 4).map((check) => check.id);
    const ruleLines = ids.map((id) => `  ${id}: error`).join('\n');
    const { fetcher, calls } = github({
      'plumbline.yaml': `rules:\n${ruleLines}\n`,
    });
    await deploy(db, config, 5, 7, live, {
      fetcher,
      run: async () => ({
        url: 'https://site.test/',
        status: 200,
        hash: 'h',
        checks: ids.map((id) => ({
          id,
          findings: [{ severity: 'error' as const, message: `${id} fails` }],
        })),
        skipped: [],
      }),
    });
    expect(
      calls.filter((c) => c.method === 'POST' && c.path.endsWith('/issues')),
    ).toHaveLength(MAX_NEW_ISSUES);
    const note = calls.find((c) => c.path.endsWith('/comments'));
    expect(String(note?.body['body'])).toContain('4 more problems than');
  });

  it('pauses between its writes to GitHub unless told not to', async () => {
    const db = await setup();
    let pauses = 0;
    await handlerOf(db, config, github().fetcher).run(5, 7, live, {
      run: failing(),
      pause: async () => {
        pauses += 1;
      },
    });
    expect(pauses).toBeGreaterThan(0);
  });

  it('logs a failure to tidy up the issues and does not throw', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: failing(),
    });
    await domainRows(db).addDomain(7, 'gone.test', 'acme/site');
    const next = github({}, { '/issues/21': 403 });
    await expect(
      deploy(
        db,
        config,
        5,
        7,
        { ...live, sha: 'next789' },
        {
          fetcher: next.fetcher,
          now: later('').now,
          run: failing('seo-links'),
        },
      ),
    ).resolves.toBeUndefined();
    expect(logs.args('error')).not.toEqual([]);
  });
});

describe('HandleDeployment, telling the repository', () => {
  const asks = { 'plumbline.yaml': 'dispatch: true\n' };

  it('sends repository_dispatch events for the live site when the file asks for them', async () => {
    const db = await setup();
    const { fetcher, calls } = github(asks);
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    const sent = calls.filter((c) => c.path.endsWith('/dispatches'));
    expect(sent.map((c) => c.body['event_type'])).toEqual([
      'plumbline.checked',
      'plumbline.failed',
    ]);
    expect(sent[0]?.body['client_payload']).toMatchObject({
      environment: 'production',
      host: 'site.test',
      errors: 1,
    });
  });

  it('sends them for a preview too', async () => {
    const db = await setup();
    const { fetcher, calls } = github(asks);
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: failing(),
    });
    const sent = calls.find((c) => c.path.endsWith('/dispatches'));
    expect(sent?.body['client_payload']).toMatchObject({
      environment: 'preview',
      url: 'https://pr-3.site.test/',
    });
  });

  it('sends nothing unless the file asks', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(calls.some((c) => c.path.endsWith('/dispatches'))).toBe(false);
  });

  it('still reports the run when the repository will not take the event', async () => {
    const db = await setup();
    const { fetcher, calls } = github(asks, { '/dispatches': 403 });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(calls.some((c) => c.path.endsWith('/issues'))).toBe(true);
  });
});

describe('a forced check', () => {
  it('checks a site again a moment after the last check, which an ordinary check would not', async () => {
    const db = await setup();
    let runs = 0;
    const run = async () => {
      runs += 1;
      return failing()();
    };
    const first = github();
    await deploy(db, config, 5, 7, live, {
      fetcher: first.fetcher,
      run,
    });
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run,
    });
    expect(runs).toBe(1);
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run,
      force: true,
    });
    expect(runs).toBe(2);
  });
});

describe('HandleDeployment of a preview', () => {
  it('checks the address of the deployment and reports it on the commit', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    const urls: string[] = [];
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: async (url) => {
        urls.push(url);
        return failing()();
      },
    });
    expect(urls).toEqual(['https://pr-3.site.test/']);
    const check = calls.at(-1);
    expect(check).toMatchObject({
      method: 'POST',
      path: '/repos/acme/site/check-runs',
      body: {
        name: 'Plumbline',
        head_sha: 'abc1234',
        conclusion: 'failure',
        details_url: 'https://pr-3.site.test/',
      },
    });
  });

  it('keeps the report and links it from the check, so no sign-in is needed to read it', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: failing(),
      appUrl: 'https://plumbline.test',
    });
    const check = calls.at(-1);
    const link = String(check?.body['details_url']);
    expect(link).toMatch(RUN_REPORT_LINK);
    const id = link.split('/').pop()!;
    expect(check?.body['external_id']).toBe(id);
    expect(await graphOf(db).previews.getPreviewReport(id)).toMatchObject({
      repo: 'acme/site',
      sha: 'abc1234',
      errors: 1,
    });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as { text: string; }, which the values it was built from or the checks around it establish
    expect((check?.body['output'] as { text: string }).text).toContain(
      `https://plumbline.test/api/previews/${id}`,
    );
  });

  it('checks a commit of a preview once, however often its deployment is reported', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    let runs = 0;
    const run = async () => {
      runs += 1;
      return failing()();
    };
    const deps = { fetcher, run, appUrl: 'https://plumbline.test' };
    await deploy(db, config, 5, 7, preview, deps);
    await deploy(db, config, 5, 7, preview, deps);
    expect(runs).toBe(1);
    expect(calls.filter((c) => c.path.endsWith('/check-runs'))).toHaveLength(1);
    await deploy(db, config, 5, 7, { ...preview, sha: 'def5678' }, deps);
    expect(runs).toBe(2);
    await deploy(db, config, 5, 7, preview, { ...deps, force: true });
    expect(runs).toBe(3);
  });

  it('links the preview and keeps nothing when the app does not know its own address', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: failing(),
    });
    expect(calls.at(-1)?.body['details_url']).toBe('https://pr-3.site.test/');
  });

  it('keeps the registered sites and their stored runs out of it', async () => {
    const db = await setup();
    await deploy(db, config, 5, 7, preview, {
      fetcher: github().fetcher,
      run: failing(),
    });
    expect(
      await services(db).reports.history.latestRuns(7, 'site.test'),
    ).toEqual([]);
    expect(
      await services(db).reports.history.latestRuns(7, 'pr-3.site.test'),
    ).toEqual([]);
  });

  it('opens no issue, whatever it finds', async () => {
    const { fetcher, calls } = github();
    await deploy(await setup(), config, 5, 7, preview, {
      fetcher,
      run: failing(),
    });
    expect(calls.some((c) => c.path.endsWith('/issues'))).toBe(false);
  });

  it('uses the preview rules of the file', async () => {
    const { fetcher, calls } = github({
      'plumbline.yaml':
        'environments:\n  preview:\n    rules:\n      seo-viewport: off\n      dnssec-valid: error\n',
    });
    await deploy(await setup(), config, 5, 7, preview, {
      fetcher,
      run: failing('dnssec-valid', 'warning'),
    });
    const check = calls.at(-1);
    expect(check?.body['conclusion']).toBe('failure');

    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the test reads this value as { summary: string; }, which the values it was built from or the checks around it establish
    const summary = (check?.body['output'] as { summary: string }).summary;
    // A DNS check, which the server could not make before, is reported at the level the file gives it.
    expect(summary).toContain('- **error**: it is wrong');
    expect(summary).toContain('Rules from `plumbline.yaml`.');
  });
});

describe('HandleDeployment of a preview, the rules in use', () => {
  it('uses the production rules for the live site and the preview rules for the preview', async () => {
    const files = {
      'plumbline.yaml':
        'environments:\n  preview:\n    rules:\n      seo-viewport: off\n',
    };
    const liveCalls = github(files);
    await deploy(await setup(), config, 5, 7, live, {
      fetcher: liveCalls.fetcher,
      run: failing(),
    });
    expect(liveCalls.calls.some((c) => c.path.endsWith('/issues'))).toBe(true);
    const previewCalls = github(files);
    await deploy(await setup(), config, 5, 7, preview, {
      fetcher: previewCalls.fetcher,
      run: failing(),
    });
    expect(previewCalls.calls.at(-1)?.body['conclusion']).toBe('success');
  });

  it.each([
    ['has no address', { url: null }],
    ['has no commit', { sha: null }],
    ['is on a private address', { url: 'https://192.168.0.5/' }],
    ['is on a bare name', { url: 'https://localhost/' }],
  ])('checks nothing when the deployment %s', async (_name, change) => {
    const { fetcher, calls } = github();
    let ran = false;
    await deploy(
      await setup(),
      config,
      5,
      7,
      { ...preview, ...change },
      {
        fetcher,
        run: async () => {
          ran = true;
          return failing()();
        },
      },
    );
    expect(ran).toBe(false);
    expect(calls.some((c) => c.path.endsWith('/check-runs'))).toBe(false);
  });

  it('does not even ask GitHub for a token when there is nothing to check', async () => {
    const { fetcher, calls } = github();
    await deploy(
      await setup(),
      config,
      5,
      7,
      { ...preview, url: null },
      { fetcher, run: failing() },
    );
    await deploy(
      await setup(),
      config,
      5,
      7,
      { ...preview, sha: null },
      { fetcher, run: failing() },
    );
    expect(calls).toEqual([]);
  });

  it('says on the commit that the preview could not be reached', async () => {
    const { fetcher, calls } = github();
    await deploy(await setup(), config, 5, 7, preview, {
      fetcher,
      run: async () => {
        throw new Error('401');
      },
    });
    expect(calls.at(-1)?.body).toMatchObject({
      conclusion: 'neutral',
      output: { title: 'The preview could not be reached' },
    });
    expect(logs.args('error')).not.toEqual([]);
  });

  it('logs a failure to create the check run and does not throw', async () => {
    const { fetcher } = github({}, { '/check-runs': 403 });
    await expect(
      deploy(await setup(), config, 5, 7, preview, {
        fetcher,
        run: failing(),
      }),
    ).resolves.toBeUndefined();
    expect(logs.args('error')).toContainEqual([
      'check run failed',
      'acme/site',
      expect.anything(),
    ]);
  });
});

describe('HandleDeployment, the sites a deployment names', () => {
  const sitesOf = async (db: Awaited<ReturnType<typeof setup>>) => {
    const domains = await domainRows(db).listDomainsOfRepo(7, 'acme/site');
    return domains
      .map((d) => [d.host, d.source, d.environment] as const)
      .toSorted(([a], [b]) => collator.compare(a, b));
  };

  it('adds the address a deployment reports as a site of its environment, and checks it', async () => {
    const db = await setup();
    const { fetcher } = github();
    const urls: string[] = [];
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_foo', url: 'https://foo.site.test/' },
      {
        fetcher,
        run: async (url) => {
          urls.push(url);
          return failing()();
        },
      },
    );
    expect(await sitesOf(db)).toEqual([
      ['foo.site.test', 'deployment', 'prd_foo'],
      ['site.test', 'manual', null],
    ]);
    expect(urls.toSorted((a, b) => Number(a > b) - Number(a < b))).toEqual([
      'https://foo.site.test/',
      'https://site.test/',
    ]);
  });

  it('takes any environment name, so each microservice has its own site', async () => {
    const db = await setup();
    const { fetcher } = github();
    const run = failing();
    for (const [name, url] of [
      ['prd_foo', 'https://foo.site.test/'],
      ['micro_svc', 'https://svc.site.test/'],
    ] as const) {
      await deploy(db, config, 5, 7, { ...live, name, url }, { fetcher, run });
    }
    const sites = await sitesOf(db);
    expect(sites.map(([host]) => host)).toEqual([
      'foo.site.test',
      'site.test',
      'svc.site.test',
    ]);
  });

  it('drops the old address of an environment that reports a new one, and closes nothing of the others', async () => {
    const db = await setup();
    const { fetcher } = github();
    const run = failing();
    const named = (url: string) => ({ ...live, name: 'production', url });
    await deploy(db, config, 5, 7, named('https://old.site.test/'), {
      fetcher,
      run,
    });
    await deploy(db, config, 5, 7, named('https://new.site.test/'), {
      fetcher,
      run,
    });
    const sites = await sitesOf(db);
    expect(sites.map(([host]) => host)).toEqual(['new.site.test', 'site.test']);
  });

  it('adds nothing for a deployment with no address, and notes it for the repository page', async () => {
    const db = await setup();
    const { fetcher } = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_foo' },
      { fetcher, run: failing() },
    );
    expect(await sitesOf(db)).toEqual([['site.test', 'manual', null]]);
    expect(await gapsOf(db)).toEqual(['prd_foo']);
  });

  it('forgets the note when the environment reports an address', async () => {
    const db = await setup();
    const { fetcher } = github();
    const run = failing();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_foo' },
      { fetcher, run },
    );
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_foo', url: 'https://foo.site.test/' },
      { fetcher, run },
    );
    expect(await gapsOf(db)).toEqual([]);
  });

  it('does not note a missing address when the file declares the sites itself', async () => {
    const db = await setup();
    const { fetcher } = github({
      'plumbline.yaml': 'sites:\n  - https://api.site.test\n',
    });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    expect(await gapsOf(db)).toEqual([]);
    expect(await sitesOf(db)).toEqual([
      ['api.site.test', 'config', null],
      ['site.test', 'manual', null],
    ]);
  });

  it('adds only the environments the file lists, and ignores the rest without a note', async () => {
    const db = await setup();
    const { fetcher } = github({
      'plumbline.yaml': 'deployments:\n  environments: ["prd_*"]\n',
    });
    const run = failing();
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'production', url: 'https://main.site.test/' },
      { fetcher, run },
    );
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_foo', url: 'https://foo.site.test/' },
      { fetcher, run },
    );
    const sites = await sitesOf(db);
    expect(sites.map(([host]) => host)).toEqual(['foo.site.test', 'site.test']);
    expect(await gapsOf(db)).toEqual([]);
  });

  it('keeps the declared sites current when the file is pushed, and notes no gap for the push', async () => {
    const db = await setup();
    const { fetcher } = github({ 'plumbline.yaml': 'sites: [a.site.test]\n' });
    const push = { ...live, name: '' };
    await deploy(db, config, 5, 7, push, {
      fetcher,
      run: failing(),
      force: true,
    });
    const sites = await sitesOf(db);
    expect(sites.map(([host]) => host)).toEqual(['a.site.test', 'site.test']);
    expect(await gapsOf(db)).toEqual([]);
    const later = github({ 'plumbline.yaml': 'sites: [b.site.test]\n' });
    await deploy(db, config, 5, 7, push, {
      fetcher: later.fetcher,
      run: failing(),
      force: true,
    });
    const laterSites = await sitesOf(db);
    expect(laterSites.map(([host]) => host)).toEqual([
      'b.site.test',
      'site.test',
    ]);
  });

  it('leaves the declared sites alone when the file could not be read', async () => {
    const db = await setup();
    await domainRows(db).addDomain(7, 'a.site.test', 'acme/site', {
      source: 'config',
    });
    const { fetcher } = github({ 'plumbline.yaml': 500 });
    await deploy(db, config, 5, 7, live, { fetcher, run: failing() });
    const sites = await sitesOf(db);
    expect(sites.map(([host]) => host)).toEqual(['a.site.test', 'site.test']);
  });

  it('settles nothing for a preview', async () => {
    const db = await setup();
    const { fetcher } = github();
    await deploy(db, config, 5, 7, preview, { fetcher, run: failing() });
    expect(await sitesOf(db)).toEqual([['site.test', 'manual', null]]);
    expect(await gapsOf(db)).toEqual([]);
  });
});

describe('HandleDeployment of a preview, against the live site', () => {
  /** A run that finds these checks, each as an error unless it is said to be a warning. */
  const finding =
    (...ids: string[]) =>
    async (): Promise<SuiteRun> => ({
      url: 'https://site.test/',
      status: 200,
      hash: 'h',
      checks: ids.map((id) => ({
        id,
        findings: [{ severity: 'error', message: `${id} is wrong` }],
      })),
      skipped: [],
    });
  const outcome = (calls: Call[]) => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- JSON.parse returns any, and the test reads the parsed text as the shape its fixture wrote
    const body = calls.at(-1)?.body as {
      conclusion: string;
      output: { title: string; summary: string };
    };
    return {
      conclusion: body.conclusion,
      title: body.output.title,
      summary: body.output.summary,
    };
  };
  /** The live site after a deployment that found these checks, so there is a baseline. */
  const withBaseline = async (...ids: string[]) => {
    const db = await setup();
    await deploy(db, config, 5, 7, live, {
      fetcher: github().fetcher,
      run: finding(...ids),
    });
    return db;
  };

  it('passes a preview that has only the problems the live site has', async () => {
    const db = await withBaseline('seo-viewport', 'seo-title-missing');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport', 'seo-title-missing'),
    });
    const result = outcome(calls);
    expect(result.conclusion).toBe('success');
    expect(result.title).toBe(
      'No new problems on pr-3.site.test (2 already on site.test)',
    );
    expect(result.summary).toContain('2 existing issues, none new');
  });

  it('fails a preview that adds an error the live site does not have, and lists it as new', async () => {
    const db = await withBaseline('seo-viewport');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport', 'seo-title-missing'),
    });
    const result = outcome(calls);
    expect(result.conclusion).toBe('failure');
    expect(result.title).toBe('1 new error on pr-3.site.test');
    expect(result.summary).toContain('1 existing issue, 1 new');
    expect(result.summary).toContain(
      '**new error**: seo-title-missing is wrong',
    );
  });

  it('mentions what the change fixed, without failing for what is left', async () => {
    const db = await withBaseline('seo-viewport', 'seo-title-missing');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport'),
    });
    const result = outcome(calls);
    expect(result.conclusion).toBe('success');
    expect(result.summary).toContain('1 fixed');
    expect(result.summary).toContain('Fixed by this change:');
  });

  it('judges a preview on its own, failing on any error, when the live site was never checked', async () => {
    const db = await setup();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport'),
    });
    expect(outcome(calls).conclusion).toBe('failure');
    expect(outcome(calls).summary).not.toContain('Compared with');
  });

  it('judges a preview on its own when the live site it is a copy of cannot be told', async () => {
    const db = await withBaseline('seo-viewport');
    await domainRows(db).addDomain(7, 'other.test', 'acme/site');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport'),
    });
    expect(outcome(calls).conclusion).toBe('failure');
  });

  it('uses the site the previews mapping of the file names', async () => {
    const db = await withBaseline('seo-viewport');
    await domainRows(db).addDomain(7, 'other.test', 'acme/site');
    const { fetcher, calls } = github({
      'plumbline.yaml': 'previews:\n  "prev*": site.test\n',
    });
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport'),
    });
    expect(outcome(calls).conclusion).toBe('success');
    expect(outcome(calls).summary).toContain(
      'Compared with the latest check of site.test',
    );
  });

  it('finds the live site by its environment name when the repository has several', async () => {
    const db = await setup();
    const run = finding('seo-viewport');
    const fetcher = github().fetcher;
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_app', url: 'https://app.site.test/' },
      { fetcher, run },
    );
    await deploy(
      db,
      config,
      5,
      7,
      { ...live, name: 'prd_api', url: 'https://api.site.test/' },
      { fetcher, run: finding() },
    );
    const app = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...preview, name: 'preview_prd_app' },
      { fetcher: app.fetcher, run },
    );
    expect(outcome(app.calls).conclusion).toBe('success');
    expect(outcome(app.calls).summary).toContain('app.site.test');
    const api = github();
    await deploy(
      db,
      config,
      5,
      7,
      { ...preview, name: 'preview_prd_api', sha: 'def5678' },
      { fetcher: api.fetcher, run },
    );
    expect(outcome(api.calls).conclusion).toBe('failure');
    expect(outcome(api.calls).summary).toContain('api.site.test');
  });

  it('leaves a new warning neutral, as it was', async () => {
    const db = await withBaseline();
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: failing('seo-viewport', 'warning'),
    });
    expect(outcome(calls).conclusion).toBe('neutral');
  });

  it('does not fail on a finding of a check the live site does not run', async () => {
    const db = await withBaseline();
    const { fetcher, calls } = github({
      'plumbline.yaml': `environments:\n  preview:\n    rules:\n      ${ONLY_ADVANCED}: error\n`,
    });
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding(ONLY_ADVANCED),
    });
    expect(outcome(calls).conclusion).toBe('neutral');
    expect(outcome(calls).summary).toContain('could not be compared');
  });

  it('applies the levels of the file to the pull request check too', async () => {
    const db = await withBaseline();
    const { fetcher, calls } = github({
      'plumbline.yaml': 'rules:\n  seo-viewport: warn\n',
    });
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: finding('seo-viewport'),
    });
    expect(outcome(calls).conclusion).toBe('neutral');
  });

  it('keeps a preview that cannot be reached neutral, as it was', async () => {
    const db = await withBaseline('seo-viewport');
    const { fetcher, calls } = github();
    await deploy(db, config, 5, 7, preview, {
      fetcher,
      run: async () => {
        throw new Error('401');
      },
    });
    expect(calls.at(-1)?.body['conclusion']).toBe('neutral');
  });
});
