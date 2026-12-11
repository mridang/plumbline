import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { includeIgnoreFile } from '@eslint/compat';
import mridangPlugin from '@mridang/eslint-defaults';
import drizzle from 'eslint-plugin-drizzle';

/** The layers whose directories are packages, each with an `index.ts` barrel. */
const PACKAGE_LAYERS = ['domain', 'lib', 'utils'];

/**
 * The names of every package: each layer's directories under `src/`.
 *
 * @returns {Promise<Record<string, string[]>>} the directory names of each layer
 */
async function packagesOf() {
  const layers = await Promise.all(
    PACKAGE_LAYERS.map(async (layer) => {
      const entries = await readdir(new URL(`src/${layer}`, import.meta.url), {
        withFileTypes: true,
      });
      return [
        layer,
        entries.filter((entry) => entry.isDirectory()).map((dir) => dir.name),
      ];
    }),
  );
  return Object.fromEntries(layers);
}

/** The directory names of every package, by layer. */
const PACKAGES = await packagesOf();

/**
 * The one file of a package that other packages may import: the database's
 * `schema.ts`, which re-exports the tables every area owns, for the few queries
 * that join across areas. An area's own `schema.ts`, `repository.ts` and
 * `repositories/` are not importable from outside the area.
 */
const SHARED_SCHEMA = '!@/domain/db/schema';

/**
 * The `no-restricted-imports` patterns for code that is not part of a package:
 * a package is imported through its barrel (`@/domain/suite`), never through
 * one of its files (`@/domain/suite/config/rules`). The package's own files and
 * its mirrored tests are the only ones that may reach inside it, so the
 * repositories and tables of an area (`repository.ts`, `repositories/`,
 * `schema.ts`) are reachable only from that area, apart from {@link SHARED_SCHEMA}.
 *
 * A package's views are the one folder of a package that is reached from outside
 * it: `@/domain/<name>/views` is its barrel, and nothing reaches into the views
 * folder past that barrel.
 *
 * @param {string | null} own - the package the files belong to, as `layer/name`
 * @param {string[]} layering - the import groups the layer forbids besides
 * @param {{ forbidViews?: boolean }} [options] - `forbidViews` stops the files
 *   (services and the rest of a package) from importing any package's views
 * @returns {object} the rule's options
 */
function packageBoundaries(own, layering, { forbidViews = false } = {}) {
  const message =
    'Import a package through its index.ts (for example `@/domain/suite`), not through one of its files.';
  const deep = PACKAGE_LAYERS.map((layer) => ({
    group: [
      `@/${layer}/*/*`,
      `@/${layer}/*/*/*`,
      ...(layer === 'domain' ? ['!@/domain/*/views'] : []),
      ...(own?.startsWith(`${layer}/`) ? [`!@/${own}/**`] : []),
      ...(layer === 'domain' ? [SHARED_SCHEMA] : []),
    ],
    message,
  }));
  const views = forbidViews
    ? [
        {
          // `dist/views` is the bundled MCP app pages, which a tool serves as a
          // resource; it is not one of the packages' React views.
          group: [
            '@/domain/*/views',
            '**/views',
            '!**/dist/views',
            '!**/dist/views/**',
          ],
          message:
            'Services never import views: a view is reached from pages and other views only.',
        },
      ]
    : [];
  return {
    patterns: [
      ...deep,
      ...views,
      ...layering.map((group) => ({
        group: [group],
        message: `This layer must not import ${group}.`,
      })),
    ],
  };
}

/** Which layers a layer may not import: the app is above the domain, the domain above lib. */
const LAYERING = { domain: ['@/app/**'], lib: ['@/app/**', '@/domain/**'] };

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
    // Boundaries. Packages expose only what their index.ts exports, so the
    // rest of the app imports a package through it and never through one of
    // its files; and `lib/` knows nothing of the domain, nor the domain of the
    // pages and routes that call it. Each package's own files and its mirrored
    // tests may reach inside it, and nothing else may.
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    rules: { 'no-restricted-imports': ['error', packageBoundaries(null, [])] },
  },
  ...['domain', 'lib'].map((layer) => ({
    files: [
      `src/${layer}/*.ts`,
      `src/${layer}/**/*.ts`,
      `src/${layer}/**/*.tsx`,
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        packageBoundaries(null, LAYERING[layer], {
          forbidViews: layer === 'domain',
        }),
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
  ...PACKAGE_LAYERS.flatMap((layer) =>
    PACKAGES[layer].flatMap((name) => [
      // A domain package's views may import services and other views; everything
      // else in the package (its services included) may not import a view.
      ...(layer === 'domain'
        ? [
            {
              files: [
                `src/${layer}/${name}/**/*.ts`,
                `src/${layer}/${name}/**/*.tsx`,
              ],
              ignores: [`src/${layer}/${name}/views/**`],
              rules: {
                'no-restricted-imports': [
                  'error',
                  packageBoundaries(`${layer}/${name}`, LAYERING[layer], {
                    forbidViews: true,
                  }),
                ],
              },
            },
            {
              files: [
                `src/${layer}/${name}/views/**/*.ts`,
                `src/${layer}/${name}/views/**/*.tsx`,
              ],
              rules: {
                'no-restricted-imports': [
                  'error',
                  packageBoundaries(`${layer}/${name}`, LAYERING[layer]),
                ],
              },
            },
          ]
        : [
            {
              files: [
                `src/${layer}/${name}/**/*.ts`,
                `src/${layer}/${name}/**/*.tsx`,
              ],
              rules: {
                'no-restricted-imports': [
                  'error',
                  packageBoundaries(`${layer}/${name}`, LAYERING[layer] ?? []),
                ],
              },
            },
          ]),
      {
        files: [
          `test/${layer}/${name}/**/*.ts`,
          `test/${layer}/${name}/**/*.tsx`,
        ],
        rules: {
          'no-restricted-imports': [
            'error',
            packageBoundaries(`${layer}/${name}`, []),
          ],
        },
      },
    ]),
  ),
  {
    // The Worker's entry additions export the Durable Objects by name. They
    // are kept out of the packages' barrels so that nothing built for the
    // pages imports `cloudflare:workers`, so this one file reaches them by
    // their module.
    files: ['src/domain/worker-extras.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^@/domain/(?!(?:modules/live/hub/user-hub|worker/probe)$)[^/]+/.+',
              message: 'Import a package through its index.ts.',
            },
            { group: ['@/lib/*/*', '@/utils/*/*', '@/app/**'] },
          ],
        },
      ],
    },
  },
  {
    // Large data or adapter file kept as one module.
    files: [
      'test/domain/mcp/http.test.ts',
      'test/domain/suite/runs/handler.test.ts',
      'test/domain/modules/issues/publisher.test.ts',
    ],
    rules: { 'sonarjs/max-lines': 'off' },
  },
];
