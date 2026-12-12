import { describe, expect, it } from '@jest/globals';

import { DeploymentDetector } from '@/domain/modules/detector/service';
import { testServices } from '../../../helpers/graph';

const detector = new DeploymentDetector(testServices().domains);

describe('isWranglerPath', () => {
  it.each([
    'wrangler.jsonc',
    'wrangler.json',
    'wrangler.toml',
    'apps/web/wrangler.jsonc',
  ])('accepts %s', (path) => expect(detector.isWranglerPath(path)).toBe(true));

  it.each([
    'package.json',
    'wrangler.yaml',
    'node_modules/x/wrangler.toml',
    'dist/wrangler.json',
    'my-wrangler.json',
  ])('refuses %s', (path) => expect(detector.isWranglerPath(path)).toBe(false));
});

describe('stripJsonComments', () => {
  it('drops line and block comments and trailing commas, keeping strings', () => {
    const text = '{ // note\n "a": "https://x.test/*", /* b */ "b": [1, 2,], }';
    expect(JSON.parse(detector.stripJsonComments(text))).toEqual({
      a: 'https://x.test/*',
      b: [1, 2],
    });
  });

  it('keeps an escaped quote inside a string', () => {
    expect(
      JSON.parse(detector.stripJsonComments(String.raw`{"a": "q\"//z"}`)),
    ).toEqual({
      a: 'q"//z',
    });
  });
});

describe('hostOfPattern', () => {
  it('reads the host of a route pattern, with or without a path or scheme', () => {
    expect(detector.hostOfPattern('Example.com/*')).toBe('example.com');
    expect(detector.hostOfPattern('https://app.example.com/api/*')).toBe(
      'app.example.com',
    );
    expect(detector.hostOfPattern('app.example.com')).toBe('app.example.com');
  });

  it('refuses wildcards, workers.dev and names that are not public', () => {
    expect(detector.hostOfPattern('*.example.com/*')).toBeUndefined();
    expect(detector.hostOfPattern('*/*')).toBeUndefined();
    expect(detector.hostOfPattern('x.me.workers.dev')).toBeUndefined();
    expect(detector.hostOfPattern('localhost')).toBeUndefined();
    expect(detector.hostOfPattern('')).toBeUndefined();
  });
});

describe('wranglerHosts', () => {
  it('reads the custom domains of a wrangler.jsonc', () => {
    const text = `{
      // the app
      "name": "site",
      "routes": [{ "pattern": "site.example.com", "custom_domain": true }, "www.example.com/*"],
    }`;
    expect(detector.wranglerHosts('wrangler.jsonc', text)).toEqual([
      'site.example.com',
      'www.example.com',
    ]);
  });

  it('reads a single route and ignores the environments', () => {
    const text =
      '{"route": "a.example.com/*", "env": {"staging": {"route": "s.example.com/*"}}}';
    expect(detector.wranglerHosts('wrangler.json', text)).toEqual([
      'a.example.com',
    ]);
  });

  it('reads a wrangler.toml, before its environments', () => {
    const text = [
      'name = "site"',
      'routes = ["a.example.com/*", "b.example.com/*"]',
      '[[routes]]',
      'pattern = "c.example.com"',
      'custom_domain = true',
      '[env.staging]',
      'route = "s.example.com/*"',
    ].join('\n');
    expect(
      detector
        .wranglerHosts('wrangler.toml', text)
        .toSorted((a, b) => Number(a > b) - Number(a < b)),
    ).toEqual(['a.example.com', 'b.example.com', 'c.example.com']);
  });

  it('finds nothing in a configuration without routes or that cannot be read', () => {
    expect(detector.wranglerHosts('wrangler.jsonc', '{"name": "x"}')).toEqual(
      [],
    );
    expect(detector.wranglerHosts('wrangler.jsonc', 'not json')).toEqual([]);
    expect(detector.wranglerHosts('wrangler.jsonc', '[]')).toEqual([]);
    expect(
      detector.wranglerHosts(
        'wrangler.jsonc',
        '{"routes": [1, {"pattern": 2}]}',
      ),
    ).toEqual([]);
  });

  it('lists a host once', () => {
    expect(
      detector.wranglerHosts(
        'wrangler.json',
        '{"routes": ["a.example.com/*", "a.example.com/x"]}',
      ),
    ).toEqual(['a.example.com']);
  });
});

describe('homepageHost', () => {
  it('reads a public website', () => {
    expect(detector.homepageHost('https://site.example.com/about')).toBe(
      'site.example.com',
    );
  });

  it('ignores GitHub pages, blanks and nonsense', () => {
    expect(
      detector.homepageHost('https://mridang.github.io/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://github.com/mridang/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://www.npmjs.com/package/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://play.google.com/store/apps/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://packagist.org/packages/a/b'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://pypi.python.org/pypi/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://plugins.gradle.org/plugin/x'),
    ).toBeUndefined();
    expect(
      detector.homepageHost('https://swiftpackageindex.com/a/b'),
    ).toBeUndefined();
    expect(detector.homepageHost('https://notnpmjs.com')).toBe('notnpmjs.com');
    expect(detector.homepageHost('')).toBeUndefined();
    expect(detector.homepageHost(null)).toBeUndefined();
    expect(detector.homepageHost()).toBeUndefined();
    expect(detector.homepageHost('http://localhost:3000')).toBeUndefined();
  });
});

describe('deploymentHosts', () => {
  it('collects the hosts of every Wrangler file, and ignores a website field that disagrees', async () => {
    const files = new Map([
      ['wrangler.jsonc', '{"route": "a.example.com/*"}'],
      ['apps/api/wrangler.toml', 'route = "api.example.com/*"'],
    ]);
    const hosts = await detector.deploymentHosts({
      paths: [
        'README.md',
        'wrangler.jsonc',
        'apps/api/wrangler.toml',
        'node_modules/x/wrangler.toml',
      ],
      read: async (path) => files.get(path) ?? '',
      homepage: 'https://www.example.com',
    });
    expect(hosts).toEqual(['a.example.com', 'api.example.com']);
  });

  it('falls back to the website field when no Wrangler route names a host', async () => {
    const hosts = await detector.deploymentHosts({
      paths: ['README.md', 'wrangler.jsonc'],
      read: async () => '{"name": "worker"}',
      homepage: 'https://www.example.com',
    });
    expect(hosts).toEqual(['www.example.com']);
  });

  it('skips a file that cannot be read', async () => {
    const hosts = await detector.deploymentHosts({
      paths: ['wrangler.jsonc'],
      read: async () => {
        throw new Error('gone');
      },
    });
    expect(hosts).toEqual([]);
  });

  it('reads at most eight Wrangler files', async () => {
    const paths = Array.from(
      { length: 12 },
      (_, index) => `p${index}/wrangler.json`,
    );
    const read: string[] = [];
    await detector.deploymentHosts({
      paths,
      read: async (path) => {
        read.push(path);
        return '{}';
      },
    });
    expect(read).toHaveLength(8);
  });
});

describe('touchesWrangler', () => {
  it('is true when a commit adds, changes or removes a Wrangler file', () => {
    expect(
      detector.touchesWrangler({ commits: [{ added: ['wrangler.jsonc'] }] }),
    ).toBe(true);
    expect(
      detector.touchesWrangler({
        commits: [{ modified: ['a/wrangler.toml'] }],
      }),
    ).toBe(true);
    expect(
      detector.touchesWrangler({ commits: [{ removed: ['wrangler.json'] }] }),
    ).toBe(true);
  });

  it('is false for other files or no commits', () => {
    expect(
      detector.touchesWrangler({ commits: [{ modified: ['src/index.ts'] }] }),
    ).toBe(false);
    expect(detector.touchesWrangler({})).toBe(false);
  });
});

describe('touchesConfig', () => {
  const pushOf = (...modified: string[]) => ({ commits: [{ modified }] });

  it.each(['plumbline.yaml', 'plumbline.yml', 'plumbline.json'])(
    'sees a change to %s',
    (file) =>
      expect(detector.touchesConfig(pushOf('src/a.ts', file))).toBe(true),
  );

  it('sees a file added or removed', () => {
    expect(
      detector.touchesConfig({ commits: [{ added: ['plumbline.yaml'] }] }),
    ).toBe(true);
    expect(
      detector.touchesConfig({ commits: [{ removed: ['plumbline.yml'] }] }),
    ).toBe(true);
  });

  it.each([
    'docs/plumbline.yaml',
    'plumbline.toml',
    'plumbline.yaml.bak',
    '.plumbline.yaml',
    'package.json',
  ])('does not take %s for the configuration', (file) =>
    expect(detector.touchesConfig(pushOf(file))).toBe(false),
  );

  it('sees nothing in a push with no commits', () => {
    expect(detector.touchesConfig({})).toBe(false);
  });
});

describe('isDefaultBranchPush', () => {
  const push = (ref?: string, branch?: string) => ({
    ref,
    repository: { default_branch: branch },
  });

  it('accepts a push to the default branch', () => {
    expect(detector.isDefaultBranchPush(push('refs/heads/main', 'main'))).toBe(
      true,
    );
    expect(
      detector.isDefaultBranchPush(push('refs/heads/master', 'master')),
    ).toBe(true);
  });

  it('refuses a push to another branch, a tag, or one that does not say', () => {
    expect(
      detector.isDefaultBranchPush(push('refs/heads/feature', 'main')),
    ).toBe(false);
    expect(detector.isDefaultBranchPush(push('refs/tags/main', 'main'))).toBe(
      false,
    );
    expect(detector.isDefaultBranchPush(push('refs/heads/main'))).toBe(false);
    expect(detector.isDefaultBranchPush(push(undefined, 'main'))).toBe(false);
    expect(detector.isDefaultBranchPush({})).toBe(false);
  });
});

describe('wranglerHosts toml scanning against the former regexes', () => {
  const old = (flags: string, ...parts: string[]): RegExp =>
    new RegExp(parts.join(''), flags);
  const former = (text: string): string[] => {
    const top =
      text.split(old('m', String.raw`^\s*\[+`, String.raw`env\.`), 1)[0] ?? '';
    const out: string[] = [];
    for (const match of top.matchAll(
      old(
        'gm',
        String.raw`^\s*(?:pattern|route)`,
        String.raw`\s*=\s*"([^"]+)"`,
      ),
    )) {
      out.push(match[1] ?? '');
    }
    for (const array of top.matchAll(
      old('gm', String.raw`^\s*routes`, String.raw`\s*=\s*\[([^\]]*)\]`),
    )) {
      for (const item of (array[1] ?? '').matchAll(/"([^"]+)"/gu)) {
        out.push(item[1] ?? '');
      }
    }
    return [
      ...new Set(out.map((pattern) => detector.hostOfPattern(pattern))),
    ].filter((host): host is string => host !== undefined);
  };

  it.each([
    'route = "a.example.com/*"\n[env.staging]\nroute = "b.example.com/*"',
    '  pattern = "a.example.com/*"\r\n\t[[env.x]]\r\nroute = "z.example.com/*"',
    'name = "w"\n\n\n   \n  [env.production]\nroutes = ["c.example.com/*"]',
    'routes = ["a.example.com/*", "b.example.com/*"]\n[ env.a ]',
    'x = 1 [env.staging]\nroute = "a.example.com/*"',
    'route="a.example.com/*"\nroute = "b.example.com/*"\n[env.x]',
    'routes = [\n  "a.example.com/*",\n  "b.example.com/*",\n]',
    'a route = "no.example.com/*"\n  route = "yes.example.com/*"',
    '[[env.a]]\nroute = "a.example.com/*"',
    'route = "a.example.com/*"\u2028  pattern = "b.example.com/*"',
    '',
  ])('agrees on %j', (text) => {
    expect(detector.wranglerHosts('wrangler.toml', text)).toEqual(former(text));
  });

  it('agrees on 100k characters of blank lines and brackets', () => {
    const blank = `${'  \n'.repeat(50_000)}route = "a.example.com/*"`;
    expect(detector.wranglerHosts('wrangler.toml', blank)).toEqual(
      former(blank),
    );
    const noise = `${'x[env.'.repeat(20_000)}\nroute = "a.example.com/*"`;
    expect(detector.wranglerHosts('wrangler.toml', noise)).toEqual(
      former(noise),
    );
  });
});

describe('isRegistryHost', () => {
  it('knows a package registry is never the site of a repository', () => {
    expect(detector.isRegistryHost('www.npmjs.com')).toBe(true);
    expect(detector.isRegistryHost('example.com')).toBe(false);
  });
});
