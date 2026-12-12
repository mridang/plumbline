import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { includeIgnoreFile } from '@eslint/compat';
import mridangPlugin from '@mridang/eslint-defaults';
import drizzle from 'eslint-plugin-drizzle';

/** The directory names under `dir` (relative to this file), sorted. */
async function directoriesOf(dir) {
  const entries = await readdir(new URL(dir, import.meta.url), {
    withFileTypes: true,
  });
  return entries
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .toSorted();
}

/** The library and utility packages, each with an `index.ts` barrel. */
const PACKAGES = {
  lib: await directoriesOf('src/lib'),
  utils: await directoriesOf('src/utils'),
};

/** The domain modules, each in `src/domain/modules/<name>/` behind a barrel. */
const MODULES = await directoriesOf('src/domain/modules');

/**
 * The workflows that are documented read models: they join tables of several
 * modules in one query that cannot change without a schema change, so they may
 * import the database and the combined schema. They still import no module's
 * repository. See `plumbline-exceptions.md` and `AGENTS.md`.
 */
const READ_MODELS = [
  'src/domain/workflows/erase-account-data.ts',
  'src/domain/workflows/find-disabled-repos.ts',
  'src/domain/workflows/find-due-sites.ts',
  'src/domain/workflows/find-visible-repo.ts',
  'src/domain/workflows/read-site-overview.ts',
];

/**
 * The other files that may import the database client or the combined schema:
 * the composition root, the Worker entry and Durable Objects, the shell's
 * rate-limit store (it picks where the counters live) and the MCP service (it
 * reads the signed-in user's row).
 */
const DATABASE_USERS = [
  'src/domain/services.ts',
  'src/domain/worker-extras.ts',
  'src/domain/worker/**',
  'src/domain/shell/limits.ts',
  'src/domain/mcp/service.ts',
];

/** The group names of one `no-restricted-imports` entry, with its message. */
const entry = (group, message) => ({ group, message });

/** Patterns that hold for the files of a lib or util package or of any code. */
const libraryDeep = (own) =>
  ['lib', 'utils'].map((layer) =>
    entry(
      [
        `@/${layer}/*/*`,
        `@/${layer}/*/*/*`,
        ...(own?.startsWith(`${layer}/`) ? [`!@/${own}/**`] : []),
      ],
      'Import a package through its index.ts (for example `@/lib/api`), not through one of its files.',
    ),
  );

/** A module is imported through its barrel `@/domain/modules/<m>`, never a file. */
const moduleDeep = (own) =>
  entry(
    [
      '@/domain/modules/*/*',
      '@/domain/modules/*/*/*',
      ...(own ? [`!@/domain/modules/${own}/**`] : []),
    ],
    'Import a module through its index.ts (for example `@/domain/modules/scans`), not through one of its files.',
  );

/** Nothing under `src/domain` or `src/lib` imports the pages and routes. */
const NO_APP = entry(
  ['@/app/**'],
  'Pages and routes sit above the domain: nothing in src/domain or src/lib imports `@/app`.',
);

/** Services, modules and workflows never import a view. */
const NO_VIEWS = entry(
  // `dist/views` is the bundled MCP app pages, which a tool serves as a
  // resource; it is not one of the React views.
  [
    '@/domain/views',
    '@/domain/views/**',
    '**/views',
    '!**/dist/views',
    '!**/dist/views/**',
  ],
  'Services, modules and workflows never import views: a view is reached from pages and other views only.',
);

/** The database client and combined schema are for the composition root only. */
const NO_DATABASE = entry(
  ['@/domain/db', '@/domain/db/**'],
  'Only services.ts, the read-model workflows, the Worker files and tests import `@/domain/db`; ask a module service instead.',
);

/** A workflow holds no table or query: it calls module services. */
const NO_REPOSITORIES = entry(
  ['**/repository', '**/repositories/**', '**/schema'],
  'A workflow imports no repository or table; call the module service. Documented read models are the only exception.',
);

/** The `no-restricted-imports` options for a list of pattern entries. */
const restrict = (...entries) => ({
  patterns: entries.flat(),
});

/**
 * The libraries that may import `lib/endpoint`, the shared request pipeline.
 * Every other library imports only `lib/core` and `utils`.
 */
const ENDPOINT_USERS = new Set(['api', 'webhooks', 'mcp']);

/**
 * One zone per library folder for `import/no-restricted-paths`. A file in a
 * library may import only its own folder, `lib/core`, `utils` (which lie outside
 * `lib/`), and, for `api`, `webhooks` and `mcp`, `lib/endpoint`. The zones
 * resolve real files, so a relative path such as `../mcp` is caught as well as
 * an alias such as `@/lib/api`.
 *
 * @param {string[]} libraries - the directory names under `src/lib`
 * @returns {object[]} the zones of `import/no-restricted-paths`
 */
function libraryZones(libraries) {
  return libraries.map((name) => ({
    target: `./src/lib/${name}`,
    from: './src/lib',
    except: [
      ...new Set([
        `./${name}`,
        './core',
        ...(ENDPOINT_USERS.has(name) ? ['./endpoint'] : []),
      ]),
    ],
    message:
      'A library imports only lib/core and utils, and api, webhooks and mcp may also import lib/endpoint.',
  }));
}

export default [
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  {
    ignores: [
      'worker-configuration.d.ts',
      'migrations/**',
      // JSONC config — comments/trailing commas trip the strict JSON
      // language the eslint-defaults preset registers for it.
      'wrangler.jsonc',
      // src/worker.ts is the wrangler entry. It imports from
      // `.open-next/worker.js` (generated post-build) and is excluded
      // from tsconfig — type-aware lint can't parse it.
      'src/worker.ts',
    ],
  },
  ...mridangPlugin.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    settings: {
      // `cloudflare:workers` is a Workers runtime built-in (like Node's
      // `node:` modules) — an ambient module with no file to resolve to.
      // Whitelist it globally so `import/no-unresolved` stays active for
      // everything else.
      'import/core-modules': ['cloudflare:workers'],
    },
  },
  {
    // Tailwind v4 drives styling through at-rules (@theme, @apply,
    // @custom-variant, …) that the css plugin's at-rule validator doesn't
    // know about. Tailwind owns this syntax, so disable just that check
    // for CSS while keeping the rest of the css ruleset active.
    // Next.js font loaders inject custom properties (e.g. --font-geist-sans,
    // --font-geist-mono) at runtime that the property validator can't see,
    // so disable no-invalid-properties for the same reason.
    files: ['**/*.css'],
    rules: {
      'css/no-invalid-at-rules': 'off',
      'css/no-invalid-properties': 'off',
    },
  },
  {
    // Drizzle safety net: a bare .delete()/.update() on the db wipes or
    // rewrites the whole table. Require a .where() on every one. Our
    // drizzle instance is reached as `this.db` in the repositories.
    files: ['src/**/*.ts'],
    plugins: { drizzle },
    rules: {
      'drizzle/enforce-delete-with-where': [
        'error',
        { drizzleObjectName: ['db'] },
      ],
      'drizzle/enforce-update-with-where': [
        'error',
        { drizzleObjectName: ['db'] },
      ],
    },
  },
  {
    // TypeScript checks unresolved identifiers better than eslint's
    // core no-undef, and the latter doesn't see Cloudflare Workers
    // ambient globals (D1Database, Fetcher, CloudflareEnv).
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    rules: {
      'no-undef': 'off',
      // The next/* plugin shipped via mridang's config doesn't load
      // here. Disable the unresolved rule definition rather than wire
      // the plugin since the underlying check is already covered by
      // next-config-typescript's compiler-level rules.
      '@next/next/no-img-element': 'off',
    },
  },
  {
    // The libraries and utilities are written to be read and reused on their
    // own, so every class, interface, member, function and type carries a
    // description, and every function documents each parameter and what it
    // returns.
    files: ['src/lib/**/*.ts', 'src/utils/**/*.ts'],
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          checkConstructors: true,
          require: {
            ArrowFunctionExpression: false,
            ClassDeclaration: true,
            FunctionDeclaration: true,
            MethodDefinition: true,
          },
          contexts: [
            'ClassDeclaration',
            'MethodDefinition:not([kind="constructor"])',
            'MethodDefinition[kind="constructor"]',
            'PropertyDefinition',
            'TSInterfaceDeclaration',
            'TSPropertySignature',
            'TSMethodSignature',
            'TSTypeAliasDeclaration',
            'FunctionDeclaration',
            'TSEnumDeclaration',
          ],
        },
      ],
      'jsdoc/require-param': [
        'error',
        {
          checkDestructured: false,
          checkConstructors: true,
          contexts: [
            'FunctionDeclaration',
            'MethodDefinition',
            'TSMethodSignature',
          ],
        },
      ],
      'jsdoc/require-param-description': 'error',
      'jsdoc/check-param-names': 'error',
      'jsdoc/require-returns': [
        'error',
        {
          contexts: [
            'FunctionDeclaration',
            'MethodDefinition',
            'TSMethodSignature',
          ],
        },
      ],
      'jsdoc/require-returns-description': 'error',
      'jsdoc/require-description': [
        'error',
        {
          contexts: [
            'ClassDeclaration',
            'MethodDefinition',
            'TSInterfaceDeclaration',
            'TSMethodSignature',
            'FunctionDeclaration',
          ],
        },
      ],
    },
  },
  {
    // Boundaries. Everything imports a lib or util package, and a domain module,
    // through its barrel, never through one of its files; nothing but the
    // composition root, the Worker files and the documented read models reaches
    // the database; and the pages and routes sit above the domain. The blocks
    // below narrow this for each part of `src/domain`. Each block lists every
    // pattern for its files, because a later block replaces an earlier one.
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(null)),
      ],
    },
  },
  {
    // The pages and routes call services, workflows and views; they never read
    // the database themselves.
    files: ['src/app/**/*.ts', 'src/app/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(null), NO_DATABASE),
      ],
    },
  },
  {
    // The rest of `src/domain` (services.ts, shell, mcp, worker, db, auth).
    files: ['src/domain/**/*.ts', 'src/domain/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          moduleDeep(null),
          NO_APP,
          NO_VIEWS,
          NO_DATABASE,
        ),
      ],
    },
  },
  {
    // The files that may import the database: the composition root, the Worker
    // entry and objects, the rate-limit store and the MCP service.
    files: DATABASE_USERS,
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(null), NO_APP, NO_VIEWS),
      ],
    },
  },
  {
    // Views import module barrels, workflows, the shell and lib/utils. They
    // reach no repository or table (`moduleDeep`, `NO_DATABASE`), and modules
    // and workflows never import them.
    files: ['src/domain/views/**/*.ts', 'src/domain/views/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(null), NO_APP, NO_DATABASE),
      ],
    },
  },
  {
    // Workflows call module services. They hold no repository, table or
    // database import, and they import no page or view.
    files: ['src/domain/workflows/**/*.ts'],
    ignores: READ_MODELS,
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          moduleDeep(null),
          NO_APP,
          NO_VIEWS,
          NO_DATABASE,
          NO_REPOSITORIES,
        ),
      ],
    },
  },
  {
    // The documented read models: one query over the tables of several modules.
    // They may import the database and the combined schema, and no module's
    // repository.
    files: READ_MODELS,
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          moduleDeep(null),
          NO_APP,
          NO_VIEWS,
          entry(
            ['**/repository', '**/repositories/**'],
            'A read model reads the combined schema, not another module repository.',
          ),
        ),
      ],
    },
  },
  {
    // The MCP endpoint is a documented exception to the layering: it sits
    // beside the workflows and imports module barrels, workflows and services.
    // No module imports it (see the module blocks).
    files: ['src/domain/mcp/**/*.ts', 'src/domain/mcp/**/*.tsx'],
    ignores: ['src/domain/mcp/service.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(null), NO_APP, NO_DATABASE),
      ],
    },
  },
  {
    // `lib/` knows nothing of the domain or of the pages and routes.
    files: ['src/lib/**/*.ts', 'src/lib/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          entry(
            ['@/app/**', '@/domain/**'],
            'lib must not import the app or the domain.',
          ),
        ),
      ],
    },
  },
  // Each domain module imports its own files, `@/lib` and `@/utils`, and
  // nothing else of the app: no other module, workflow, view, shell, mcp,
  // services, database or page. What it needs from elsewhere is a port.
  ...MODULES.map((name) => ({
    files: [
      `src/domain/modules/${name}/**/*.ts`,
      `src/domain/modules/${name}/**/*.tsx`,
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          entry(
            [
              ...MODULES.filter((other) => other !== name).flatMap((other) => [
                `@/domain/modules/${other}`,
                `@/domain/modules/${other}/**`,
              ]),
              '@/domain/modules',
              '@/domain/workflows',
              '@/domain/workflows/**',
              '@/domain/views',
              '@/domain/views/**',
              '@/domain/shell',
              '@/domain/shell/**',
              '@/domain/mcp',
              '@/domain/mcp/**',
              '@/domain/services',
              '@/domain/db',
              '@/domain/db/**',
              '@/domain/auth/**',
              '@/domain/worker/**',
              '@/domain/worker-extras',
              '@/app/**',
            ],
            'A module imports only its own files, @/lib and @/utils; what it needs from another module is a port in its ports.ts.',
          ),
        ),
      ],
    },
  })),
  // A module's mirrored tests may import its files.
  ...MODULES.map((name) => ({
    files: [
      `test/domain/modules/${name}/**/*.ts`,
      `test/domain/modules/${name}/**/*.tsx`,
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(libraryDeep(null), moduleDeep(name)),
      ],
    },
  })),
  {
    // A library never reaches another library except through `lib/core`, and
    // `lib/endpoint` for api, webhooks and mcp. See `libraryZones`.
    files: ['src/lib/**/*.ts', 'src/lib/**/*.tsx'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          basePath: import.meta.dirname,
          zones: libraryZones(PACKAGES.lib),
        },
      ],
    },
  },
  {
    // The library and utility tests are copied to the sibling apps with the
    // code they test, so they import nothing of this app: no domain, page or
    // component, and no helper that reaches the app's services, schema or
    // migrations. They use neutral fixtures instead.
    files: [
      'test/lib/**/*.ts',
      'test/lib/**/*.tsx',
      'test/utils/**/*.ts',
      'test/utils/**/*.tsx',
    ],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          basePath: import.meta.dirname,
          zones: [
            {
              target: 'test/lib',
              from: [
                'src/domain',
                'src/app',
                'test/helpers/suite-parts.ts',
                'test/helpers/session.ts',
                'test/helpers/graph.ts',
                'test/helpers/db/sqlite-db.ts',
                'test/helpers/db/sqlite-d1.ts',
                'test/helpers/db/migrations.ts',
              ],
              message:
                'Library tests must not import the app. Use a neutral fixture from test/helpers.',
            },
            {
              target: 'test/utils',
              from: [
                'src/domain',
                'src/app',
                'test/helpers/suite-parts.ts',
                'test/helpers/session.ts',
                'test/helpers/graph.ts',
                'test/helpers/db/sqlite-db.ts',
                'test/helpers/db/sqlite-d1.ts',
                'test/helpers/db/migrations.ts',
              ],
              message:
                'Utility tests must not import the app. Use a neutral fixture from test/helpers.',
            },
          ],
        },
      ],
    },
  },
  // A lib or util package's own files, and its mirrored tests, may reach inside it.
  ...['lib', 'utils'].flatMap((layer) =>
    PACKAGES[layer].flatMap((name) => [
      {
        files: [
          `src/${layer}/${name}/**/*.ts`,
          `src/${layer}/${name}/**/*.tsx`,
        ],
        rules: {
          'no-restricted-imports': [
            'error',
            restrict(
              libraryDeep(`${layer}/${name}`),
              ...(layer === 'lib'
                ? [
                    entry(
                      ['@/app/**', '@/domain/**'],
                      'lib must not import the app or the domain.',
                    ),
                  ]
                : []),
            ),
          ],
        },
      },
      {
        files: [
          `test/${layer}/${name}/**/*.ts`,
          `test/${layer}/${name}/**/*.tsx`,
        ],
        rules: {
          'no-restricted-imports': [
            'error',
            restrict(libraryDeep(`${layer}/${name}`)),
          ],
        },
      },
    ]),
  ),
  {
    // The Worker's entry additions export the Durable Objects by name. They
    // are kept out of the barrels so that nothing built for the pages imports
    // `cloudflare:workers`, so this one file reaches `UserHub` by its module.
    files: ['src/domain/worker-extras.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        restrict(
          libraryDeep(null),
          {
            regex: '^@/domain/modules/(?!live/hub/user-hub$)[^/]+/.+',
            message: 'Import a module through its index.ts.',
          },
          NO_APP,
        ),
      ],
    },
  },
  {
    // Modules and workflows export classes, plus the types and constants their
    // callers need. Behaviour lives in a class that gets what it uses through
    // its constructor; there is no exported free function and no exported
    // arrow function.
    files: [
      'src/domain/modules/**/*.ts',
      'src/domain/modules/**/*.tsx',
      'src/domain/workflows/**/*.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ExportNamedDeclaration > FunctionDeclaration',
          message:
            'Export a class, not a function: put the behaviour in a class with constructor injection.',
        },
        {
          selector: 'ExportDefaultDeclaration > FunctionDeclaration',
          message:
            'Export a class, not a function: put the behaviour in a class with constructor injection.',
        },
        {
          selector:
            'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]',
          message:
            'Export a class, not a function constant: put the behaviour in a class with constructor injection.',
        },
        {
          selector:
            'ExportDefaultDeclaration > :matches(ArrowFunctionExpression, FunctionExpression)',
          message:
            'Export a class, not a function: put the behaviour in a class with constructor injection.',
        },
      ],
    },
  },
  {
    // Large data or adapter file kept as one module.
    files: [
      'test/domain/mcp/http.test.ts',
      'test/domain/workflows/handle-deployment.test.ts',
      'test/domain/modules/issues/publisher.test.ts',
    ],
    rules: { 'sonarjs/max-lines': 'off' },
  },
];
