# Architecture notes

Requirements as stated by the architect. Decisions from each module review are added here.

## Principles

- Everything in `lib/` is designed as a reusable library, even though it is not published. Plumbline is refactored first, then copied to the other projects.
- Code is encapsulated in an object-oriented style: behaviour lives in classes.
- No dependencies between packages inside `lib/` unless explicitly allowed.
- Every package has a barrel file (`index.ts`) that exports only the necessary classes. The public surface is then visible in one place.
- Components are built for unit testing, with dependencies injected.
- Files over about 150-200 lines signal a design problem.
- No mutable code.
- Features keep their own persistence next to them. Do not group code by technical layer.

## Interfaces and testing

- If you expect several implementations of the same thing, add an interface. A test implementation injected through the constructor counts as one.
- Every component is unit testable without mocks or spies. Tests pass in small real implementations.

## Methods

- No private methods. A method that deserves to exist is public and tested.
- No single-use methods. Inline a step that only one caller needs.

## Dependencies and wiring

- `lib/` modules can import `utils/` (base64, clock and similar).
- All objects are built in one composition root. Libraries have no factory methods that create their own dependencies.
- Dependencies are held as `private readonly` fields. That is allowed. Private methods are not.

## File naming and layout

- Prefer one-word file names. The directory supplies the rest: `generators/aes128gcm.ts`, not `secret-generator.ts`.
- Use subdirectories as a taxonomy, so that variants of one thing sit together. Add depth only where it helps reading.

## Language and documentation

- Use modern TypeScript where possible.
- Each package's `index.ts` carries detailed documentation: what the package is, its goals, the parts and how they fit, and how to use it with a working example. A reader who has never seen the package must understand how to use it from that comment alone.

## Next.js library (`lib/next/`)

- One shared base, `endpoint/`, with `api/`, `webhooks/` and `mcp/` built on it. The three can import `endpoint/` but never each other.
- All three are used the same way: build an object, register with `.on(...)`, export `.handlers()` from the route file.
- Webhooks take a provider (signature check, event name, delivery ID). One route per provider.
- An MCP server is one URL.

## Type safety

- Watertight. Registering a handler for something that does not exist is a compile error.
- The API response format must not change.

## One pattern for API, webhooks and MCP

This replaces the `lib/next/` placement above: the libraries are `lib/endpoint`, `lib/api`, `lib/webhooks` and `lib/mcp`, with no Next.js dependency. `site` is still to be discussed.

- Harmonize: a pattern chosen in one library is used in the others.
- Each is built as `new X({ auth }).on(key, { input, output, handle }).handlers()`.
- The key is the HTTP method (API), the event name (webhooks) or the tool name (MCP).
- `handle` always receives `{ input, caller }`.
- Input and output are Zod schemas, and all three libraries apply them the same way. Errors are thrown as one error class.
- `.on()` returns a new object. Unknown and duplicate keys are compile errors.

## Rollout

- One branch per repo. The first pull request contains only the `lib/` refactor.
- `lib/` is byte-identical in every project: change it in Plumbline, then copy it.
- Avoid coupling to Next.js, so the libraries can be used with other frameworks.

## Models and validation

- Data shapes are classes that declare their own rules: `class SearchInput extends Model({ text: z.string() }) {}`.
- This applies across the whole code base. No inline Zod anywhere else.
- Handlers are classes too, with dependencies passed to the constructor.
- The `Model` base and `ModelError` live in `lib/core/models/`. `lib/core` is the one library that every other library can import.
- One standard contract everywhere: `X.parse(data)` in, `x.toJSON()` out, `X.schema` for documentation, `ModelError` on failure. Models are read-only.
- Repositories take and return models. Database rows do not leave them.

## Sign-in and OAuth (proposed by the architect)

- Better Auth does Google and GitHub sign-in. `lib/google` goes away. `lib/github` keeps only the API client and webhooks.
- The OAuth server is `lib/oauth`, beside `lib/mcp`, built on Better Auth and configured by each app.

## Platform

- The platform is invisible to the rest of the code. Interfaces live in `lib/core/platform/` (Database, Cache, Limiter, Origin, Settings, Background, Assets, Queue<T>, Channel<T>), Cloudflare versions in `lib/cloudflare/`, and only the composition root connects them.
- Use generics where they make an interface reusable.
- Settings are a Model that is parsed at startup. Libraries never read settings. They receive plain values.

## Process

- Ask the architect questions as design points come up. Do not wait to be asked.

- Review one module at a time, interactively. Ask what is liked and disliked.
- Finish a thorough plan before any execution.

## Decisions per module

### lib/push

Under review.

## Web middleware

- `lib/web` is middleware that you configure once. It wraps every request (headers, caching, rate limits, standard files).
- It does not depend on Next.js.

## What a sibling app needs to copy lib and utils

The directories `packages/web/src/lib/` and `packages/web/src/utils/` and their mirrors under `packages/web/test/lib/` and `packages/web/test/utils/` are copied byte for byte. Plumbline is the canonical copy. Every file of these four directories is in the copy, because the app's own `site.ts` lives in `src/domain/`, not in `src/utils/`. An app that receives them also needs everything below, and nothing else.

- **Packages (dependencies):** `zod` (every model), `drizzle-orm` (`drizzle-orm/d1`, `drizzle-orm/sqlite-core` in lib/cloudflare/database), `better-auth` with `better-auth/adapters/drizzle` and `better-auth/plugins` (lib/oauth), `@better-auth/cimd` and `@better-auth/mcp` (lib/oauth), `jose` (lib/oauth and lib/push), `@modelcontextprotocol/server` (lib/mcp) and `@opennextjs/cloudflare` (`getCloudflareContext` in lib/cloudflare/runtime). Tests also use `@jest/globals`.
- **Runtime:** Node 24 for `node:sqlite` (the D1 test engine), `node:crypto` and `node:http` in the copy. The Cloudflare Workers runtime provides `cloudflare:workers`, which lib/cloudflare and utils/tracing load; tests get a stub.
- **Test helpers copied with the tests:** `test/helpers/data.ts`, `double.ts`, `logs.ts`, `recorder.ts`, `tracing.ts`, `crypto.ts`, `edge-limits.ts`, `github-signature.ts`, `db/counters-table.ts`, `db/d1-engine.ts` and `stubs/cloudflare-workers.ts`. None of them imports app code; the ESLint rule below keeps it that way for direct imports.
- **Helpers that must not be copied into lib or utils tests:** `suite-parts`, `session`, `graph`, `db/sqlite-db`, `db/sqlite-d1` and `db/migrations`. They read the app's migrations or services.
- **jest.config.mjs:** the `moduleNameMapper` entries `^cloudflare:workers$` (to `test/helpers/stubs/cloudflare-workers.ts`) and `^@/(.*)$` (to `src/$1`), the `testMatch` pattern, the `.gitignore`-driven `modulePathIgnorePatterns`, and the `globalSetup` and `globalTeardown` (`test/helpers/setup.ts` and `teardown.ts`, which import nothing). The `.css` and `@/app/_fonts` mappers are app-only and are not needed for lib.
- **knip.config.ts (repository root):** `ignoreUnresolved` for `test/helpers/stubs/`, because the Jest config maps `cloudflare:workers` and the CSS and font imports to those stubs, and knip resolves the mappings from the root.
- **tsconfig.json:** `compilerOptions.paths` maps `@/*` to `./src/*`, and the sibling extends `@tsconfig/node24`.
- **eslint.config.mjs:** the `@mridang/eslint-defaults` preset, and the `import/no-restricted-paths` zones that stop `test/lib` and `test/utils` from importing `src/domain`, `src/app`, `src/components` or the app-only helpers above. The `import/no-restricted-paths` zones for `src/lib` (one per library folder) also come with the copy.
- **Not copied, not needed:** `src/domain/**`, `src/app/**`, `src/components/**`, `test/domain/**`, `test/app/**`, and the app's `migrations/`. Libraries never import them.
