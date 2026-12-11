# Agent instructions

This package adds extra hints to [webhint](https://webhint.io). Every hint is a small class built with `defineHint`, listed in the registry, and tested against a real webhint scan.

## HTTP header coverage (standing rule)

This package aims to check **every HTTP response header documented by MDN that is not deprecated**. The canonical list is the [MDN HTTP headers reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers). Whenever this project is next worked on, reconcile our `headers` set against that page: for every non-deprecated **response** header (request-only headers such as `Accept`, `Sec-Fetch-*` or `User-Agent` are out of scope — a scanner only sees responses), there must be a hint that checks its presence and/or validity and/or best-practice value. A deprecated header (for example `X-XSS-Protection`, `Expect-CT`, `Public-Key-Pins`, `Feature-Policy`, `Pragma`, `Warning`, `Tk`) is checked the other way: a hint that reports when it _is_ present. Headers that only appear on specific responses (`WWW-Authenticate`, `Content-Range`, `Allow`, `Accept-Ranges`) are checked for validity when present and are otherwise not applicable. When MDN adds a header, add a hint for it; do not wait to be asked.

## Commands

Run every command through devbox, inside this directory.

- `devbox run -- npm test -- --coverage=false <path>` runs tests.
- `devbox run -- npx tsc --noEmit -p tsconfig.jest.json` type checks source and tests.
- `devbox run -- npx eslint <paths>` lints. Never suppress a warning inline and never turn a rule off.
- `devbox run -- npx prettier --write <paths>` formats.
- `devbox run -- npm run build` compiles to `dist/`.

Do not run `npm install` unless you have been told to. Use Node built-ins and the `@hint/*` packages that are already installed. Do not add a dependency that needs a native binary.

## Layout

This repository is an npm-workspaces monorepo. The hints package lives in `packages/hints/`, with the companion `@mridang/webhint-formatter-plumbline` in `packages/formatter/`, `@mridang/lighthouse-plugin-plumbline` in `packages/lighthouse/`, the Docker scan server `@mridang/plumbline-docker` in `packages/docker/` (a private, unpublished package shipped only as the `mridang/plumbline` image), the CLI `@mridang/plumbline` in `packages/cli/` (the `plumbline` executable, built on oclif: one command class per command in `src/commands/`, listed in `src/commands.ts`, with the work in `src/run.ts`; it also owns the scan and report logic the Docker server imports), the agent skills and Claude Code plugin `@mridang/plumbline-skills` in `packages/skills/` (listed in the repository's `.claude-plugin/marketplace.json`), and the web app `@mridang/plumbline-web` in `packages/web/` (plumbline, a private Next.js app deployed to Cloudflare Workers; see below). The paths below are relative to `packages/hints/`. Commands run from the repository root through devbox and operate over every workspace.

- `src/core/` shared helpers: `defineHint`, `groups`, `http` (header helpers), `page` (`onPage`, `onSite`). Do not edit these; add your own helper file instead.
- `src/lib/` pure logic with no webhint types (parsers, validators, scoring). Put anything non-trivial here so it can be tested without a scan.
- `src/hints/<set>/<id>.ts` one hint per file, default export of `defineHint(...)`.
- `src/hints/<set>/index.ts` lists the set's hints in an exported array. This is the only registration needed.
- `test/` mirrors `src/`: `src/lib/x.ts` is tested by `test/lib/x.test.ts`, and `src/hints/<set>/<id>.ts` by `test/hints/<set>/<id>.test.ts`. Never create a test file named after a feature, a bug or a review. Never create a catch-all test file.

## Taxonomy

Every hint is placed once in `src/core/taxonomy-data.ts` (section, subsection, tags, tier, target, control, `since`, `added`); that file is the single source of truth, and `defineHint` stamps it on the hint's metadata. Sections belong to display groups, tags come from a closed list, and names must stay unique across sections, tags, targets, tiers and sources (a section that is also a tag is a declared twin). Ids of checks, sections, tags and sets are permanent. `src/core/selectors.ts` resolves the names `--group` and the web API take, and `ALIASES` in `groups.ts` keeps the old group names working. Every hint needs at least one origin in `src/core/origins.ts`. A new hint gets a placement, an `added` month and an origin, or the taxonomy tests fail.

## Writing a hint

A hint has an `id` (kebab-case, unique), a `name`, a one-sentence `description`, a `category`, the `groups` it belongs to, an optional `reference` link, and a `setup(context)` that subscribes to webhint events. Use `onPage` for work on the scanned page (its headers and DOM) and `onSite` for work that fetches other URLs, resolves DNS or opens connections after the scan.

`groups` lists the original source (`observatory`, `owasp`, `opengraph`, `agent-ready`, `webbkoll`, `internetnl`, `files`) and every topic that applies (`security-headers`, `tls`, `dns`, `privacy`, `seo`, `social`, `email`, `agent`). A hint may be in several groups. Keep the original source group even when a check came from more than one source: list each.

Messages state the problem plainly. Report with `severity` `Severity.error` for a failed rule, `Severity.warning` for advice and `Severity.hint` for information. Where a source defines levels, keep them.

Comment generously: a doc comment on every hint saying what is checked, where the rule comes from and why, and inline comments for non-obvious logic.

## What a finding carries

Webhint's report shows more than the message, so fill in what applies. `defineHint` already adds the hint's reference as "Further reading" to every finding; do not add it again.

- **Markup at fault:** pass `element` (the DOM element) in the report options. Webhint then works out the line and column and the code snippet itself. For something that is missing, pass the element it belongs in (for example `<head>`) and a `codeSnippet` with `codeLanguage: 'html'` showing the tag to add.
- **Header at fault:** pass `codeLanguage: 'http'` and a `codeSnippet` of the offending header line (`Name: value`), or of the header to add when it is missing.
- **File at fault:** pass the offending line as `codeSnippet` and its position as `location` (`{ line, column }`).
- **Everything else** (DNS records, certificates, ciphers, requests): pass a `codeSnippet` of the evidence, such as the record or the list of offending items.
- **Resource:** report against the URL that was inspected, not always the page.
- Keep messages, severities and thresholds as they are; this is detail only. Tests assert the extra fields (`sourceCode`, `location`) on the returned problems.

## Tests

- Unit-test pure logic in `src/lib` directly, with every failure path and edge case.
- Test each hint with `runHint(hint, routes)` from `test/helpers/run-hint.ts`. It starts a local server, runs one real scan with only that hint switched on and returns the problems. Cover the passing case, each failing case and each warning.
- Tests never touch the internet. Hints that resolve DNS, query DNS-over-HTTPS, open TLS connections or call third-party APIs take their client as an injectable dependency with a real default, and tests pass a fake or point at a local server.
- Every rule has a test that fails without it.

## Web app

`packages/web/` is plumbline, a Next.js app on Cloudflare Workers laid out like the sibling apps (chowdown, broadsheet, scenery, marshall). Its own `eslint.config.mjs`, `jest.config.mjs` and `tsconfig.json` are the siblings' files; the root `lint` and `test` scripts run them after their own. Every package it uses is a devDependency, because OpenNext bundles them into the Worker and the Docker image must not carry them.

**Layout.** `src/app/` is the Next routes and pages (a route file is the controller of its URL); `src/components/` is the UI; `src/domain/` is the app's own logic, one package directory per capability, and each package owns everything about it (its service, its tables in `schema.ts` and its repositories in `repository.ts` or `repositories/`, and subfolders by role once it has more than about eight files); `src/lib/` is generic libraries that know nothing of plumbline's tables or rules; `src/utils/` is small shared helpers and ports. `test/` mirrors `src/`. The copy shared with the sibling apps is the whole of `src/lib/` and `src/utils/`, and their mirrors `test/lib/` and `test/utils/`. Plumbline is the canonical copy: these directories are byte-identical in every app that receives them, so a change is made here and then copied, never made per repository, and it goes to all five apps. The packages and configuration a copy needs are listed in `ARCHITECTURE-NOTES.md` under "What a sibling app needs to copy lib and utils". Not shared, because the apps differ: `src/domain/mcp/` and the shell file `src/app/_metadata.ts`. Per-app, never shared: `src/domain/brand.ts` (the identity the shell reads), `src/domain/site.ts`, `src/domain/**/app.ts`, the rest of `src/domain/`, the pages and routes under `src/app/`, and most of `src/components/`.

**Packages expose only services.** Every directory under `src/domain/`, `src/lib/` and `src/utils/` is a package with an `index.ts`, and the barrel exports only what code outside the package uses: the service class and the types and constants its callers need, never helpers, schemas or test seams. Code outside a package imports it through the barrel (`@/domain/suite`, `@/lib/api`, `@/utils/log`); inside a package, files import each other by relative path. A deep import (`@/domain/suite/config/rules`, `@/lib/api/read`) from outside the package is a lint error, and so is reaching another area's tables or repositories (`schema.ts`, `repository.ts`, `repositories/`), apart from `@/domain/db/schema`, which re-exports every area's tables for Drizzle and for the few queries that join across areas (`no-restricted-imports` in `eslint.config.mjs`), as are `src/domain/**` and `src/lib/**` importing `@/app/**` and `src/lib/**` importing `@/domain/**`. A package's own tests, under the mirrored `test/<layer>/<package>/`, may import its modules directly; every other test goes through the barrel. The one exception is `src/domain/worker-extras.ts`, which reaches the Durable Objects `UserHub` (`live/hub/user-hub.ts`) and `ProbeScanner` (`suite/scanning/probe.ts`) by module because they are kept out of the barrels (nothing built for the pages may import `cloudflare:workers`).

**Services.** `src/domain/services/index.ts` is the composition root: `class Services` has one member per capability (`domains`, `reports`, `scans`, `github`, `suite`, `auth`, `badges`, `live`, `push`, `account`, `mcp`), built once per database in dependency order and reached through `services()`, the only place that does `new` on a service. `getDatabase()` returns the same client for the same D1 binding, so one request gets one graph. The packages are `account`, `auth` (Better Auth sign-in, sessions, the OAuth server for the MCP endpoint; its tables, the app's `users` and Better Auth's, are `auth/schema.ts`), `badge`, `checks` (the catalogue, rule sets and the browsing of checks), `db` (the Drizzle client, and `schema.ts`, which re-exports every area's tables; migrations are in `migrations/`), `domains`, `github` (the GitHub App: API client, link between Google and GitHub accounts, deployment detection, the sync that adds the hosts found as domains, webhook deliveries; off until its settings are set, see `packages/web/README.md`), `http` (what the web shell is given), `live` (the dashboard stream), `mcp` (the endpoint, its tools under `mcp/tools/<tool>/` and the views), `push`, `reports`, `scans` (starting a scan from the page, `scans/outcome.ts` holds the outcome types), `session` (`getCurrentUser` for pages and routes; it imports `next/headers`, so it is kept out of `auth`, which browser bundles reach) and `suite`.

`src/domain/suite/` runs the checks a successful GitHub deployment starts (`deployment_status` webhook), in folders by role: `config/` (`loader.ts` reads the repository's `plumbline.yaml` through `parser.ts`, `rules.ts` holds the levels and builds the rule sets from `src/domain/checks/sets.ts`, `json-schema.ts` builds the JSON Schema of `plumbline.yaml`, served at `/schemas/plumbline.schema.json` outside `/api`), `runs/` (the deployment handler and runner, the run builder, the dispatcher and `report-writer.ts`, which writes the text of a run), `findings/` (what a scan found and how two runs differ), `issues/` (`publisher.ts` keeps one issue for each check of each live site and creates the check run of a preview, `events.ts` follows what people do to those issues, `pauser.ts` turns a repository off), `scanning/` (the scanner client, the `ProbeScanner` in `probe.ts`, `queue.ts`, `trigger.ts` and the plan `limits.ts`) and `repositories/` (the run, issue, preview and queue tables' repositories). A scan takes longer than a webhook delivery may keep working, so the webhook and the cron trigger only leave a job (`scanning/queue.ts`; the job is stored in the D1 table `pending_scans`, one row per key, and the message to the Cloudflare Queue `plumbline-scans` only names the key); the queue's consumer (the Worker's `queue` handler in `src/domain/worker-extras.ts`) claims the job with a lease and runs it in a `ProbeScanner` Durable Object named for the job, so every job has a container of its own; a failed job is released and retried with a growing delay, then dead-lettered to `plumbline-scans-dlq`, and the cron sweep (`scanning/trigger.ts`) sends again any job that has waited over an hour. The consumer's `max_concurrency` plus the page scans' `INTERACTIVE_SHARDS` (`src/domain/scans/scanner-client.ts`) must not exceed the container's `max_instances`: they are set side by side in `wrangler.jsonc` and `test/wrangler-config.test.ts` holds them to it. The catalogue: `scripts/build-catalogue.mjs` writes the list of checks to `dist/catalogue.ts` before every build, test, type check and lint, and `scripts/build-views.mjs` bundles the views into `dist/views/`.

REST resources live under `src/app/api/`; the contract is `packages/web/openapi.json` (only `/api`, kept honest by `test/openapi.test.ts`) and follows the `api-design` skill. What is not REST sits outside `/api`: the sign-in and link flows `/auth/*`, the live stream `/events`, the GitHub webhook `/webhooks/github`, the badge `/badge/*` and the report pages `/r/{id}`.

## Scanner

Every scan runs in the `ProbeScanner` Durable Object (`src/domain/suite/scanning/probe.ts`, binding `PROBE`): the real hint classes, driven by a stand-in for webhint's engine (`packages/cli/src/engine/engine.ts`, `core.ts`), in the object itself. The whole catalogue with the engine and the probe client bundles to about 1.5 MB, 290 KiB gzipped, against a Worker limit of 10 MB; it loads in workerd because `#hint` resolves to `packages/hints/src/worker/hint.ts` under the `workerd` condition of the hints `package.json`, and `packages/cli/src/engine/probe/shims.ts` gives two CommonJS packages the `__filename` they expect. The object serves `POST /run {url}`, which streams one JSON line per event: `ready` with the list of checks, a `done` outcome per check as it finishes, then `end`, or `unreachable` when the page cannot be fetched. `POST /jobs` runs one queued job in the same object.

What a Worker cannot do is asked of the probe (`probe/`, specified in `probe/README.md`): one static OpenSSL program on an empty image of about 5 MB, in the object's own container (`containers` in `wrangler.jsonc`, instance type `basic`, started on demand and stopped when idle: a few seconds after a queued job, two minutes after a page scan). It makes TLS handshakes with chosen versions, ciphers, signature algorithms and groups (batched, because a scan makes about 550), the SMTP STARTTLS dialog, TCP connections to chosen ports, `openssl s_client` runs for the checks that read its output, and every HTTP exchange of the scan, so the headers a check reads are the ones the site sent a visitor (a Worker's own `fetch` drops `Alt-Svc` and decodes `Content-Encoding`). The probe refuses non-public addresses itself, on the address it connects to. The client is `packages/cli/src/engine/probe/` (`client.ts`, `protocol.ts`, `fetch.ts`); `install.ts` puts it under the replaceable network clients of the hints (`tlsProbe`, `mailNet`, `network`, `compression`, `openssl`, the DANE chain fetch), once, for the process, with the probe of the running scan found through an `AsyncLocalStorage`, and keeps one DNS answer and one route lookup for each name and address within a scan. The Node CLI runs the same hints with `packages/cli/src/engine/run-scan.ts` and the guard in `guard.ts`.

A container's outgoing address comes from a shared pool and a mail server may refuse it (Cloudflare's own mail servers answer `554 … found on one or more RBLs`). The mail checks then say they could not test, and `neutralWhenUntested` (`packages/cli/src/engine/core.ts`) skips them, so the last result stands and an open issue is not closed because a check could not look. The checks that need script run in a real page (`BROWSER_ONLY`) are shown as skipped. The page's outcome types are in `src/domain/scans/outcome.ts`. The probe's own test is `packages/cli/test/engine/probe/probe-image.test.ts`, which builds the image and runs it.

## Entry points and limits

Every way into the app is a library endpoint, and each runs its requests in the order its library sets: REST resources (`@/lib/api`, refusals as `ApiError`), GitHub webhooks (`@/lib/webhooks`, which checks the signature itself) and the MCP endpoint (`McpEndpoint` in `@/lib/mcp`, which refuses by origin, then method, then token, body and rate limit; `McpService` configures it). The route file only hands each exported method to a service: `src/app/**/route.ts` exports `GET`, `POST` and so on, and keeps only what decodes the request, calls services and shapes the response. Pages and components never import a route; what a page and a route share is a service. Everything that limits a request counts through the port in `src/utils/limit.ts`; `src/domain/limits.ts` is the one place that picks where the counters live, and the edge limiter, the shell's `/health` probe of the Worker's database binding and its documents are assembled in `src/domain/http/protections.ts`. Reading a body with a size limit is `src/utils/body.ts`.

## Dependency overrides

The root `package.json` overrides a few dependencies of webhint's packages (`@hint/connector-puppeteer`, `cacache`, `@mapbox/node-pre-gyp`, `update-notifier`, and three hint and utility packages) to versions that fix published advisories. Each is scoped to the webhint package that asks for the old version, so it stops applying when webhint moves on, and each uses a caret range so patch releases still flow. Delete an entry once webhint's own release asks for a fixed version.

The overrides only apply to this repository's install and the Docker image, not to people who install the published packages from npm. Most of them touch code the CLI never runs (the update checker, the npm registry cache, the optional presets), and forcing a new major version there can break that code if a path is ever enabled. The Puppeteer override is the exception: the CLI runs it, and `scan.ts` carries a small shim for the one method the connector calls that Puppeteer 25 renamed. Do not set the connector's `detached` or `ignoreHTTPSErrors` options without checking them against Puppeteer 25.

## Commits

Conventional Commits, short body under 100 columns, no trailers and no attribution of any kind. The lead commits; agents do not.

## References

Every source is listed in `README.md`. Keep a rule's wording and thresholds faithful to its source, and link the source in the hint's `reference`.
