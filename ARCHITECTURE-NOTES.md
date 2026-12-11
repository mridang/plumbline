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

- **Packages (dependencies):** `zod` (every model), `drizzle-orm` (`drizzle-orm/d1`, `drizzle-orm/sqlite-core` in lib/cloudflare/database), `better-auth` with `better-auth/adapters/drizzle` and `better-auth/plugins` (lib/oauth), `@better-auth/cimd` and `@better-auth/mcp` (lib/oauth), `jose` (lib/oauth and lib/push), `@modelcontextprotocol/server` (lib/mcp) and `@opennextjs/cloudflare` (`getCloudflareContext` in lib/cloudflare/runtime). Tests also use `@jest/globals` and `package-directory` (`test/lib/ui/base/layout.test.tsx`). `lib/ui` (the interface primitives, see below) needs `react` and `react-dom` (the tests render with `react-dom/server`) and `next`, for `next/link` and `next/navigation`. A React context would be the other way to inject the link, but a Server Component renders these primitives and cannot read one, so the framework's own link and pathname hook stay.
- **Runtime:** Node 24 for `node:sqlite` (the D1 test engine), `node:crypto` and `node:http` in the copy. The Cloudflare Workers runtime provides `cloudflare:workers`, which lib/cloudflare and utils/tracing load; tests get a stub.
- **Test helpers copied with the tests:** `test/helpers/data.ts`, `double.ts`, `logs.ts`, `recorder.ts`, `tracing.ts`, `crypto.ts`, `edge-limits.ts`, `github-signature.ts`, `db/counters-table.ts`, `db/d1-engine.ts`, `stubs/cloudflare-workers.ts` and `render.ts` (renders a component to HTML; it reads Next's router contexts from `next/dist/shared`). None of them imports app code; the ESLint rule below keeps it that way for direct imports.
- **Helpers that must not be copied into lib or utils tests:** `suite-parts`, `session`, `graph`, `db/sqlite-db`, `db/sqlite-d1` and `db/migrations`. They read the app's migrations or services.
- **jest.config.mjs:** the `moduleNameMapper` entries `^cloudflare:workers$` (to `test/helpers/stubs/cloudflare-workers.ts`) and `^@/(.*)$` (to `src/$1`), the `testMatch` pattern, the `.gitignore`-driven `modulePathIgnorePatterns`, and the `globalSetup` and `globalTeardown` (`test/helpers/setup.ts` and `teardown.ts`, which import nothing). The `.css` and `@/app/_fonts` mappers are app-only and are not needed for lib.
- **knip.config.ts (repository root):** `ignoreUnresolved` for `test/helpers/stubs/`, because the Jest config maps `cloudflare:workers` and the CSS and font imports to those stubs, and knip resolves the mappings from the root.
- **tsconfig.json:** `compilerOptions.paths` maps `@/*` to `./src/*`, and the sibling extends `@tsconfig/node24`.
- **eslint.config.mjs:** the `@mridang/eslint-defaults` preset, and the `import/no-restricted-paths` zones that stop `test/lib` and `test/utils` from importing `src/domain`, `src/app` or the app-only helpers above. The `import/no-restricted-paths` zones for `src/lib` (one per library folder, `ui` included) also come with the copy.
- **Theme variables:** `lib/ui` takes its colours from the `--color-*` tokens the app defines in `globals.css`; a sibling defines the same names (see "Interface primitives" below).
- **Not copied, not needed:** `src/domain/**` (the views under `src/domain/*/views/` included), `src/app/**`, `test/domain/**`, `test/app/**`, and the app's `migrations/`. Libraries never import them.

## Interface primitives (lib/ui)

`src/lib/ui/` holds the generic interface primitives, moved out of `src/components/ui` and `src/components/ui-app` and the icon set `src/components/icons.tsx`. `base/` holds the building blocks (buttons, callouts, cards, dialogs, popovers, layout, page headers, number badges, copy fields and `cn`), `app/` the data widgets (tables, tabs, badges, stats, code blocks, the status dot and the rest), and `icons.tsx` the icons. Everything is imported through the barrel `@/lib/ui`; the files inside import each other by relative path.

The look is in the class names, which name the app's tokens (`bg-ink`, `text-muted`, `border-line`, `ring-accent`, …). A sibling app copies `lib/ui` and defines each token it uses as a `--color-*` variable in its own `globals.css`. The tokens the primitives use and Plumbline defines are: `accent`, `brand`, `error-ink`, `error-tint`, `failed`, `field`, `highlight`, `ink`, `line`, `muted`, `night`, `on-highlight`, `on-ink`, `on-night`, `paper`, `passed`, `skipped`, `subtle`, `success`, `surface` and `warned`. `error-tint` and `error-ink` are the values Tailwind's `red-50` and `red-800` have, so the error callout keeps its colours.

Plumbline's `globals.css` does not define four tokens that the primitives use: `sand`, `marigold`, `flame` and `danger`. A class for an undefined token generates no colour, so those surfaces are drawn without that colour today (the neutral callout's background and the button's danger variant among them). They are left as they are, so Plumbline's look does not change; defining them is a visual decision for the owner.

A primitive imports only `lib/core`, `utils` and `lib/ui`, plus the framework modules `react`, `next/link` and `next/navigation`, which the copy needs as listed under "What a sibling app needs to copy lib and utils". Nothing in `lib/ui` imports from the app, the domain or `components`, and the package barrel is `src/lib/ui/index.ts`.

## Sibling components and their lib/ui exports

Each sibling's generic `ui/` components were compared with `lib/ui`. Where a sibling component has the same job as an export, the export is the one place for it, with a variant prop where the siblings differed. The table lists each sibling file, the export it maps to, and what was done. "Added" means the primitive is new in `lib/ui` in this change, "variant" means a variant was added to an existing export, and "not added" means the component is domain-specific or was left for a later change, with the reason.

| Sibling file                                                                                | lib/ui export                                                        | Status                                                                                                                                                   |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| broadsheet `ui/skeleton`, chowdown `ui/skeleton`, marshall (none)                           | `Skeleton`, `SkeletonFrame` (`tone` bar or block, `corners`)         | Added. Merged the two same-name skeletons into one with a `tone` variant.                                                                                |
| broadsheet `ui/notice`, marshall `ui/notice`                                                | `Callout` (`plain`, `error`, `success`)                              | Variant. `info` maps to `plain`, `danger` to `error`, `success` added. Notice's `role` prop is not carried over: `error` is announced, the rest are not. |
| broadsheet `ui/field` and `ui/input` `Field`                                                | `Field` (`id` prop)                                                  | Added. The sibling takes a children function and calls `useId`, which does not work in Server Components, so the id is a prop.                           |
| broadsheet `ui/input` `Toggle`, chowdown (none)                                             | `Toggle`                                                             | Added. The knob uses `bg-surface` and `shadow-xs`, the app's tokens, in place of `bg-white` and `shadow-raised`.                                         |
| chowdown `ui/accordion`                                                                     | `Accordion`, `AccordionItem`, `AccordionTrigger`, `AccordionContent` | Added. The chevron uses `ChevronIcon` from `lib/ui/icons`.                                                                                               |
| chowdown `ui/breadcrumb`                                                                    | `Breadcrumb`, `Crumb`                                                | Added. Uses `next/link` (documented exception above).                                                                                                    |
| chowdown `ui/text-link`                                                                     | `TextLink` (`inline`, `strong`)                                      | Added. The sibling colour `text-ember` is `text-accent` here.                                                                                            |
| chowdown `ui/button`, broadsheet `ui/button`, marshall `ui/button`, scenery `ui/button`     | `Button`, `ButtonLink`, `buttonClass`                                | Existing. Not compared variant by variant in this change; see open items.                                                                                |
| chowdown `ui/card`, broadsheet `ui/card`                                                    | `Card`                                                               | Existing.                                                                                                                                                |
| chowdown `ui/dialog`, broadsheet `ui/dialog`                                                | `Dialog`, `DialogContent`, `DialogTitle`, `DialogDescription`        | Existing.                                                                                                                                                |
| chowdown `ui/layout`, broadsheet `ui/layout`, marshall `ui/layout`, scenery `ui/layout`     | `Container`, `Eyebrow`, `Heading`                                    | Existing.                                                                                                                                                |
| chowdown `ui/page-header`, broadsheet `ui/page-header`                                      | `PageHeader`                                                         | Existing.                                                                                                                                                |
| chowdown `ui/popover`, broadsheet `ui/popover`, marshall `ui/popover`, scenery `ui/popover` | `Popover`, `POPOVER_ITEM`, `PopoverLabel`, `PopoverSeparator`        | Existing.                                                                                                                                                |
| chowdown `ui/copy-field`, marshall `ui/copy-field`                                          | `CopyField`                                                          | Existing.                                                                                                                                                |
| chowdown `ui/number-badge`, marshall `ui/number-badge`                                      | `NumberBadge`                                                        | Existing.                                                                                                                                                |
| chowdown `ui/section`                                                                       | `Section` (app)                                                      | Existing.                                                                                                                                                |
| chowdown `ui/segmented`                                                                     | `SegmentedControl`, `SegmentedLinks` (app)                           | Existing.                                                                                                                                                |
| chowdown `ui/live-search-field`                                                             | `SearchField` (app)                                                  | Existing.                                                                                                                                                |
| chowdown `ui/empty-state`                                                                   | `EmptyState` (app)                                                   | Existing.                                                                                                                                                |
| broadsheet `ui/tabs`                                                                        | `TabList`, `TabPanel` (app)                                          | Existing.                                                                                                                                                |
| broadsheet `ui/badge`                                                                       | `Badge` (app)                                                        | Existing.                                                                                                                                                |
| broadsheet `ui/menu`, chowdown `ui/chip`, chowdown `ui/pill`                                | `FilterChip` (app) and the popover items                             | Not added. A menu is a popover of items, and a chip or pill is `FilterChip`. Revisit if a sibling needs a menu that is not a popover.                    |
| broadsheet `ui/toast`, marshall `site/toaster` and `site/toast`                             | none                                                                 | Not added. A toast needs a provider and shared state, which is a feature decision. Open item.                                                            |
| chowdown `ui/toggle-link`                                                                   | none                                                                 | Not added. It is a link that looks like a toggle, and it is only used by the sibling's recipe filters. Open item.                                        |
| chowdown `ui/tint-tile`                                                                     | none                                                                 | Not added. It takes the recipe `Tone` from the sibling's domain code.                                                                                    |
| chowdown `ui/difficulty`, `ui/facet`, `ui/request-deletion`, `ui/use-focus-on-change`       | none                                                                 | Not added. Domain code or hooks specific to one sibling.                                                                                                 |
| broadsheet `ui/icons`, chowdown `icons`, marshall `icons`                                   | `lib/ui/icons`                                                       | Existing. The sibling icon sets were not merged; new icons are added when a feature needs them.                                                          |

Open items: the `Button` variants of the four siblings were not compared one by one, so a sibling button variant that Plumbline lacks may still be missing. The `text-danger` and `border-danger` classes in `button.tsx` still name a token that Plumbline does not define. The `Toast` and `ToggleLink` primitives need a decision on their behaviour before they are added.
