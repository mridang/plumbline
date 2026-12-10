# Plumbline

The website at [plumbline.apps.mrida.ng](https://plumbline.apps.mrida.ng): type a domain and see the outcome of every [plumbline](../hints/README.md) check. Sign in with Google to keep a list of domains, choose which checks run for each, and keep each domain's reports. Built as a Next.js app on Cloudflare Workers (OpenNext), laid out like the sibling apps chowdown and broadsheet.

The package, `@mridang/plumbline-web`, is private: it is never published, only deployed.

Every check runs on the server, in the `ProbeScanner` Durable Object (the hints package), which asks a small probe container (`probe/`, a static OpenSSL program of about 5 MB) for what a Worker cannot do itself: TLS handshakes, mail dialogs, TCP connections and HTTP exchanges with the headers exactly as sent. The page asks the Worker to start a scan (`POST /api/scans`), which checks the address and signs a scan id with `SCAN_SECRET`, then asks it to run (`POST /api/scans/{id}/run`); the object starts the container on demand and streams its results to the page as each check finishes. The probe refuses any address that is not public, including the ones a redirect or a DNS answer leads to. Only the checks that need script run in a real page (`agent-webmcp`, `privacy-local-storage`) are skipped.

`scripts/build-catalogue.mjs` writes the list of checks to `dist/catalogue.ts` from the built hints package before every build, test, type check and lint, and `scripts/build-views.mjs` bundles the MCP views into `dist/views/`.

## Layout

A route file under `src/app/` is the controller of its URL: it builds the controller (`ApiController`, `GitHubWebhook` or the MCP controller) as a module const that is not exported, exports only the HTTP methods Next allows, and does no more than decode the request, call services and shape the response. The services are classes in `src/domain/<area>/`, wired once in `src/domain/services/index.ts` and reached through `services()`; each area also owns its tables (`schema.ts`) and its repositories (`repository.ts` or `repositories/`). `src/lib/` holds the generic libraries that know nothing of plumbline's tables or rules. Every package directory exposes only what its `index.ts` exports (its service and the types and constants callers use); other code imports a package through it (`@/domain/suite`, never `@/domain/suite/config/rules`), and a deep import is a lint error.

## Stack

- Next.js 16 (App Router), React 19 and Tailwind 4, on Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`)
- D1 with Drizzle for people, domains, their checks and reports
- devbox pins Node 22
- Jest for unit tests, Cypress for end-to-end tests
- `@mridang/eslint-defaults` for linting

## Google setup

Signing in asks for identity only (`openid email profile`). Scanning and the list of checks need no sign-in; keeping domains and reports does.

In Google Cloud, create an **OAuth client ID** (Web application) and add these **Authorized redirect URIs**:

- `http://localhost:3737/api/auth/callback/google` (dev)
- `https://plumbline.apps.mrida.ng/api/auth/callback/google` (prod)

Settings, in `packages/web/.env` locally (gitignored) and as Worker secrets in production (see [Deploy](#deploy)):

```sh
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
SESSION_SECRET=     # openssl rand -base64 32; Better Auth's secret: signs the session cookie and encrypts its stored tokens
SCAN_SECRET=        # openssl rand -base64 32; signs scan ids
```

There is no dev login and no fallback secret: when a sign-in setting is missing, `/auth/login` answers 503 naming what is missing. `APP_URL` is optional (the public origin, when it can't be read from the request), and `MCP_ALLOWED_ORIGINS` (comma-separated exact origins) lets a browser-based MCP client call `/mcp`.

## GitHub app

The `/github` page finds the repositories of a person that are deployed web applications and adds the sites they serve to their domains, so their checks can be run. It is off until the GitHub App's settings are set, and nothing else on the site depends on it.

How the accounts are tied together: a person signs in with Google, then connects GitHub from the `/github` page. GitHub's OAuth flow proves who the GitHub user is, and the app links that GitHub user id to the Google account that is signed in (one GitHub account to one person, and an installation to the person who linked it). The GitHub sign-in token is used for three reads (who they are, and which installations of the app they can reach) and is then dropped; only the ids and names are kept. The app reads repositories as itself, with short-lived installation tokens.

A repository's sites come from up to four places, and each site remembers which one named it (`domains.source`):

1. **A deployment.** Every successful deployment that is not a preview and reports an address (`environment_url`, https only) makes that address a site of the repository, whatever the environment is called (`production`, `prd_foo`, `micro_svc`), so a repository of several services has a site for each. An environment that later reports a different address replaces its old site. Only `environment_url` is read: the `target_url` of a deployment is where its log is (for GitHub Actions, a page on github.com), never the site, and an address on GitHub or a package registry is never taken for a site. Set it in the workflow that deploys: `environment:` with `name: production` and `url: https://example.com`. A deployment that reports no address adds nothing, and the repository's page says which environment it was and how to fix it.
2. **`plumbline.yaml`.** Its `sites:` list (see below) names sites by hand, and `deployments.environments` limits which environments count.
3. **The Wrangler routes**, then **the website field**, used only while 1 and 2 have named nothing for the repository: a Wrangler configuration (`wrangler.jsonc`, `wrangler.json` or `wrangler.toml`, at the root or in a subfolder) names the domains it is served on in its top-level `routes` or `route` (custom domains and route patterns; wildcard routes and `workers.dev` addresses are skipped), and when it names none the repository's website field is used. The website field is last because it goes stale: a project moves and the field still names the old address.
4. **A person**, from the dashboard or the API (`manual`), whose sites nothing ever removes.

The repository's sites are those of 1 and 2 together, else those of 3. A site is dropped when the place it came from stops naming it: a file that no longer lists an address, an environment that now reports another address, a Wrangler route or website field once a deployment or the file names a site. A repository that could not be read, or a `plumbline.yaml` that could not be read, changes nothing. Each site is a domain of the owner, tagged with its repository, up to the limit of fifty domains. A repository that deploys somewhere other than a Cloudflare Worker is found through its deployments, or by listing its sites in `plumbline.yaml`.

Every check runs on the server, in the `ProbeScanner` object (the same one the pages use; see `src/domain/suite/scanning/probe.ts`), so a run started by GitHub has the same checks as one started from the domain's page: TLS, certificates, DNS and mail as well as the page checks. When GitHub reports a successful deployment (a `deployment_status` event) the webhook only leaves a job with the scan queue (`src/domain/suite/scanning/queue.ts`) and answers at once: a scan takes tens of seconds, longer than a delivery may keep working. The job is kept in D1 (`pending_scans`) and the queue's consumer runs it in a scanner Durable Object of its own, so each job has its own container and many repositories are checked at the same time (the limit is set in `wrangler.jsonc`: the consumer's `max_concurrency` plus the page scans must fit in the container's `max_instances`). Several deployments in a row of one repository cause one scan, of the newest commit; a failed job is retried with a growing delay and then goes to the dead-letter queue, which is logged, and the cron trigger sends again any job that has waited over an hour. A delivery that GitHub sends again is recognised by its id and leaves one job.

The queues must exist before the Worker is deployed (the deploy workflow creates them if they are missing; the API token needs the Queues Edit permission): `wrangler queues create plumbline-scans` and `wrangler queues create plumbline-scans-dlq`. The rules (below) say which of the checks count; a check the scanner could not run this time (it timed out, or it needs a real browser) keeps what the previous run found, so a slow check does not make a problem look fixed and then found again. A run where no check ran at all is treated as a site that could not be reached, never as a clean one.

What a deployment starts depends on what was deployed. A deployment is a preview when GitHub marks it short-lived (`transient_environment`) or its environment is named like one (Preview, Staging, a review app, a pull request); anything else is the live site.

- **The live site.** The scanner checks each site found in that repository (up to five, three at a time) and stores the run (`suite_runs`, the latest twenty per site), compared with the previous one so what the deployment broke or fixed is known. The sites are checked together, and a commit that was already checked is not checked again unless the rules changed. A run that finds what the previous one did, under the same rules, still brings its issue up to date, so an issue that failed to update, or that a person deleted, is put right by the next deployment. The findings go to one issue for each check that finds a problem on each site (so a repository that deploys two sites has two issues for the same failing check), titled `[Plumbline] Mobile viewport is set on example.com`, labelled `plumbline`, with a hidden marker (`<!-- plumbline:example.com:seo-viewport -->`), what was found, how to fix it, and the exact `plumbline.yaml` lines that turn the check off. An issue is edited when what its check finds changes, with no comment. When the problem is gone the app comments with the pull request (and commit) that fixed it, found through the deployed commit, and closes the issue; when it comes back it comments and reopens the same issue. When the rules stop asking for a check (it is turned off, what it finds no longer reaches the `issues` level, or it left the catalogue) or the repository stops deploying the site, the next deployment closes the issue and says why. A person who closes an issue while its problem is still there has it reopened, with a note that says not to close it and how to turn the check off instead; after three reopenings the app leaves it closed, says so, and the problem is still reported in Plumbline. An issue a person deletes is replaced by a new one. A first run on a site with many problems opens at most twenty issues, a short pause apart, and says on the last one that more will follow on the next runs, so a new installation is not flooded. Only errors open an issue unless `issues: warning` says otherwise, and `issues: off` stops the app from opening issues and closes the ones it opened. Two deliveries cannot open two issues for one check of one site, and a message that only changes in its numbers ("took 1234 ms") counts as the same problem, so an issue is not edited because a page got a little slower. Sites that had one issue for all their problems (the app's first design) get those issues closed once, with a note, and new issues for each check that still fails.
- **A preview.** The scanner checks the address the deployment names (`environment_url`), nothing else, and reports a check run called Plumbline on the deployed commit, which GitHub shows on the pull request. The check fails only for problems the change brought: the preview's findings are compared with the latest run of the live site it is a copy of (the baseline), by check, and an error the live site does not have fails it, a new warning leaves it neutral, and problems the live site already has pass it with a summary such as "3 existing issues, none new" (problems the change fixed are mentioned). The live site is never guessed. In order: the `previews:` mapping of `plumbline.yaml` (an environment-name pattern and the host of a site of the repository); the repository's only site, when it has one; the one site whose environment name is the preview's with the words that only say "preview" (`preview`, `pr`, `staging`, `review`, `dev`, `pull`, `request`) and any numbers taken away (`preview_prd_foo` and `pr-12-prd_foo` are `prd_foo`), when exactly one matches. With none of these, or when the live site has never been checked, the preview is judged on its own and any error fails it. A finding of a check the live site's rules do not run cannot be compared and leaves the check neutral. The levels of `plumbline.yaml` apply as they do to the live site. A full report is kept under a link that needs no sign-in, and no issue is opened. A preview that cannot be reached (a login in front of it, for one) gets a neutral check run that says so, and never fails.

A cron trigger (every ten minutes) re-checks the sites found through GitHub that have not been checked for six hours, a few at a time, the longest-waiting first, so a site is still looked at when nothing is deployed. A run that failed because the scanner was busy or restarting does not count as a check, so the site stays due. It uses the recommended rules (it does not read `plumbline.yaml`) and opens no issues. The person who installed the GitHub App for a repository can turn its checks off when it has deployments they do not want checked (nobody else can, though others who see the repository see the switch disabled with the reason; the server answers 403 to them; the switch on the repository's page and in the dashboard menu, or `PUT /api/users/self/repositories/disabled/{owner}/{repo}`): its deployment and push webhooks are dropped, the schedule skips its sites, and its open issues are closed with a note that checks were turned off. Turning checks on again resumes them with the next deployment or schedule.

### Choosing the rules with plumbline.yaml

A repository needs no configuration: its sites get the `plumbline:recommended` rules on the live site and on previews. To change that, put a `plumbline.yaml` (or `plumbline.yml`, or `plumbline.json`) in the root of the repository. It is read the way ESLint reads its configuration, at the deployed commit, so a pull request that changes it changes the rules of its own preview.

```yaml
extends: plumbline:recommended # a rule set, or a list of them; later ones win
rules:
  seo-viewport: error # off, warn, error or on (0, 1 and 2 work too)
  technical-lazy-loading: off
environments: # changes for one kind of deployment
  preview:
    extends: plumbline:advanced
    rules:
      seo-http-status: warn
issues: error # which findings open an issue: error, warning or off
enabled: true # false turns every check of this repository off
sites: # addresses to check, in addition to the ones deployments report
  - https://api.example.com
deployments:
  environments: [production, 'prd_*'] # which environments are sites (default: every one that is not a preview)
previews: # which live site a preview is compared with
  'pr-*': app.example.com
```

A level says how a rule reports. `off` turns it off, `warn` and `error` report everything it finds as a warning or an error, and `on` keeps each finding's own severity, which is what the rule sets use. A rule that is in no rule set is off until the file turns it on. The environments are `production` (the live site) and `preview`; an environment's settings are applied on top of the file's.

The rule sets are worked out from the catalogue (`src/domain/checks/sets.ts`), not listed by hand. Each check has a tier (`recommended`, `advanced` or `experimental`) and a section. `plumbline:recommended` is what a site gets with no file: the recommended checks of every section that is on by default. `plumbline:advanced` adds the advanced checks of those sections, `plumbline:experimental` holds every experimental check and `plumbline:all` every check. Every section also has `plumbline:<section>/recommended`, `/advanced` and `/experimental` (a section with no check of a tier has an empty set, so the name stays stable), and a section that is opt-in joins by name (for example `extends: plumbline:email/recommended`). Profiles such as `plumbline:profile/store` and `plumbline:profile/publisher` are listed by hand in the hints package and are meant to be added to the recommended set. The `/checks` page lists every check with its tier, section, tags and sources.

Any check of the catalogue can be named as a rule, so a file can turn on DNS or mail rules for previews (`environments.preview.rules`). The file is read as far as 32 KB. A mistake in the file (a rule that does not exist, a level that is not one, a key it does not know, text that is not YAML) never fails a run: what can be read is used, and each mistake is listed, made safe to show (no mentions or links) and cut to the first twenty, in the summary of the check run or the issue.

When `plumbline.yaml` changes on the default branch the live site is checked again under the new rules, even a moment after the last check.

`enabled: false` at the top of the file turns every check of the repository off (the default is `true`). It works like the switch on the repository's page: deployment and push webhooks are dropped, the schedule skips the repository's sites, its issue events are ignored, and its open issues are closed once with a comment saying the checks were turned off in `plumbline.yaml`. It is read from the default branch: a live deployment or a push of the file that shows the flag turns the repository off, and the repository shows as paused with the reason "Turned off in plumbline.yaml". Setting it back to `true` (or removing the key) and pushing the file resumes checks with that push; a push of the file is the only webhook a repository that is off still processes, and only to notice the flag change (it reads the file and runs the full check only once the flag is gone). The file is the source of truth, so the switch is read-only while it says `false`, and the app never turns the flag back on itself; a file that cannot be read leaves the state as it was. A branch whose preview says `enabled: false` is not checked, without turning anything off for the repository. A repository is off when either the switch or the file says so.

`sites:` lists addresses (an https address or a host name) to check as sites of the repository, in addition to the ones its deployments report; it is the way to name a site that no deployment reports, and it changes when the file is pushed to the default branch. `deployments.environments` limits which deployment environments become sites: names or patterns (`*` for any run of characters, `?` for one, case is ignored), such as `[production, "prd_*"]`; without it every environment that is not a preview counts. An address that cannot be a site (not https, on GitHub, not a public domain name) is ignored and reported as a problem of the file.

#### Checking the file in your editor

The file has a JSON Schema, served at <https://plumbline.apps.mrida.ng/schemas/plumbline.schema.json>. It lists every key, every rule set and every rule (each check of the catalogue, with what it looks at), and refuses what the reader reports as a mistake, so the editor completes names and underlines a rule that does not exist or a level that is not one. It is generated from the reader and the catalogue (`src/domain/suite/config/json-schema.ts`), so a check added later is in it with no change, and the tests hold it to the reader. Point the file at it with a comment on the first line:

```yaml
# yaml-language-server: $schema=https://plumbline.apps.mrida.ng/schemas/plumbline.schema.json
extends: plumbline:recommended
```

For VS Code with the Red Hat YAML extension, or any editor that reads the same settings, map it once instead (`.vscode/settings.json`):

```json
{
  "yaml.schemas": {
    "https://plumbline.apps.mrida.ng/schemas/plumbline.schema.json": [
      "plumbline.yaml",
      "plumbline.yml"
    ]
  }
}
```

A `plumbline.json` cannot carry a `$schema` key (the reader reports it as an unknown key), so map it in the editor's settings the same way. The schema is served as `application/schema+json` with `Access-Control-Allow-Origin: *`, an `ETag` and an hour of public cache.

Create a GitHub App (Settings, Developer settings, GitHub Apps) with:

- **Callback URLs** (GitHub apps take several), each on `https://plumbline.apps.mrida.ng` in production and `http://localhost:3737` for development: `/auth/github/link/callback` (linking a GitHub account to a sign-in) and `/api/auth/callback/github` (signing in with GitHub, Better Auth's callback). The earlier `/api/github/callback` still answers, with a redirect to the first, until the settings are changed; then delete `src/app/api/github/callback/route.ts`.
- **Request user authorization (OAuth) during installation:** ticked. GitHub then disables the Setup URL and Redirect on update and sends people back to the callback URL, which is what the app wants (it needs the sign-in `code` only that flow supplies). Leave Enable Device Flow off.
- **Webhook URL:** `https://plumbline.apps.mrida.ng/webhooks/github`, with a webhook secret. The earlier `/api/github/webhook` still answers with the same handler until the setting is changed; then delete `src/app/api/github/webhook/route.ts`.
- **Permissions:** Repository permissions: Contents (read-only for the repository's files and `plumbline.yaml`; read and write only if you want `repository_dispatch` events, see below), Deployments (read-only), Issues (read and write, for the issues that track each check of a site), Checks (read and write, for the check run on a preview), and Pull requests (read-only, to name the pull request that fixed a problem). Metadata is read-only by default.
- **Subscribe to events:** Repository (a repository that is deleted, archived, renamed or transferred reads the installation again, and a deleted one takes its sites off the dashboard), Push (a push to a Wrangler file reads the installation again, and a push of `plumbline.yaml` to the default branch checks the live site again), Deployment status (a successful deployment runs the checks) and Issues (an issue a person closes, reopens or deletes is noted). The installation events are always sent: an installation that is removed is forgotten, and one that is created, gets new permissions accepted or is unsuspended is read again, as is one whose repositories change.

### Hooking into the results

A repository that sets `dispatch: true` in `plumbline.yaml` gets a `repository_dispatch` event after each run of its live site or a preview: `plumbline.checked` every time, and `plumbline.failed` as well when there are errors. A workflow listens for them:

```yaml
on:
  repository_dispatch:
    types: [plumbline.failed]
jobs:
  react:
    runs-on: ubuntu-latest
    steps:
      - run: echo "${{ github.event.client_payload.host }} has ${{ github.event.client_payload.errors }} errors"
```

The payload has `version`, `environment`, `url`, `host`, `sha`, `conclusion`, `errors`, `warnings`, `hints` and the first ten `findings` (`id`, `severity`, `message`). GitHub only accepts the event when the app has Contents set to read and write; without it the event is not sent and the failure is logged, and the issue and check run are unaffected.

### Who sees what

A person can sign in with Google (`/auth/login`) or with GitHub (`/auth/github`), including an owner of an organization that installed the app and anyone with access to one of its repositories. When they sign in, GitHub is asked, with the app's own sign-in, which repositories of the installed app they can reach (`/user/installations/{id}/repositories`), and those are kept per person (`user_repositories`). The dashboard shows the sites they added themselves and every site of those repositories, so a member sees the stats of the repositories they have access to and nothing else; live updates and notifications of a site go to everyone who can see its repository. What GitHub said is honoured for twelve hours: a person who loses access on GitHub stops seeing a repository within that time, or at their next sign-in, whichever comes first. Only the person who connected an installation can change it; the rest see the dashboard.

### Reports are made by commit, not by time

A site's checks run when a commit is deployed (and a preview's when its deployment succeeds); what they find is shown live and kept by commit. A commit that has been checked is not checked again, however long ago, unless the rules in `plumbline.yaml` changed. Nothing is reused because a clock says it is recent: the badge is checked with the server every time (it answers 304 when the score has not changed), a preview report is kept under its id and never changes, and a site is asked whether its page changed with its own `ETag` or `Last-Modified`, never left alone because of its `max-age`. The only thing that runs on a timer is the re-check, every ten minutes, of sites found through GitHub that have gone six hours without a check, which catches a site that changed without a commit.

Changing the permissions of an installed app asks each owner to accept them, and until they do the app keeps the old ones. Without the Issues or Checks permission a deployment is still checked and stored, and the failure to report it is logged.

Then set, in `packages/web/.env` locally and as Worker secrets in production:

```sh
GITHUB_APP_ID=
GITHUB_APP_SLUG=          # the app's name in github.com/apps/<slug>
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_PRIVATE_KEY=       # the downloaded .pem; newlines may be written \n or &
GITHUB_WEBHOOK_SECRET=
```

GitHub cannot reach `localhost`, so to try webhooks locally forward them with a tunnel; the connect and install flow itself works against `http://localhost:3737`.

## The live dashboard and notifications

`/dashboard` shows every repository and site of the signed-in person and how each stands, and updates as checks run, with no refreshing. A per-person Durable Object (`UserHub`, `src/domain/live/hub/user-hub.ts`) holds the open server-sent-event streams and replays what a reconnecting browser missed from the `live_events` table; the same pattern as marshall's `RepoHub`. A check tells the dashboard when it begins and ends (`src/domain/live/service.ts`).

Notifications use Web Push with VAPID, as in marshall. The public key and subject are `vars` in `wrangler.jsonc`; the private key is a secret, `VAPID_PRIVATE_KEY` in `packages/web/.env` locally and `wrangler secret put VAPID_PRIVATE_KEY` in production. Without it notifications are simply off. A person is told when a site starts to fail, is fixed, stops answering, or has a different number of problems after a check (`src/domain/live/change-narrator.ts`), and turns them on per device on the dashboard.

## Moving to the Workers Paid plan

Every number that depends on the Cloudflare plan is in `src/domain/suite/scanning/limits.ts`: how many sites one deployment checks, how many a cron trigger re-checks, and how many are checked at the same time. The Free plan's values are the default. This account is on Paid: `WORKERS_PLAN` is `paid` in the `vars` of `wrangler.jsonc` and the cron trigger fires every ten minutes. To go back to Free, set it to `free` and use `*/30 * * * *` (the Free plan allows five cron triggers per account).

## Connecting an assistant (MCP)

Plumbline is an MCP server at `https://plumbline.apps.mrida.ng/mcp`, protected with OAuth 2.1 as the [MCP authorization spec](https://modelcontextprotocol.io/specification/latest/basic/authorization) describes. Add that URL as a connector in ChatGPT, Claude or any MCP client, sign in with Google when asked, and approve the assistant on `/connect`. There is no secret to copy.

Plumbline is listed for the [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.mridang/plumbline`; the listing is [`server.json`](server.json).

- **Scopes:** `checks:read` (list checks, domains and reports) and `checks:write` (add and remove domains, choose their checks).
- **Tools:** `list_checks`, `list_domains`, `list_repositories` (what the dashboard shows: the person's own sites and those of the repositories they can see on GitHub), `get_domain`, `list_reports`, `get_report` (drawn as an MCP Apps view), `add_domain`, `remove_domain`, `configure_checks` and `scan_domain`. The checks never run on the server, so `scan_domain` says how to run a scan (the Plumbline page, or the CLI command) instead of starting one.
- **Discovery:** `/.well-known/oauth-protected-resource/mcp` (RFC 9728) and `/.well-known/oauth-authorization-server/api/auth` (RFC 8414).
- **Authorization server:** [Better Auth](https://www.better-auth.com) (`mcp()` and `cimd()`, under `/api/auth`), which also signs people in with Google or GitHub and keeps their sessions. Clients register with Client ID Metadata Documents; dynamic registration is off. PKCE `S256` required; refresh tokens rotate.
- **Protocol:** the official MCP SDK (`@modelcontextprotocol/server`), which serves both protocol eras.
- **Disconnect:** the connected apps in the account.

## REST API

The app's data is a REST API under `/api`, designed to the [Zalando RESTful API guidelines](https://opensource.zalando.com/restful-api-guidelines/) (`snake_case` JSON, RFC 3339 timestamps, RFC 9457 problem details). The full contract is [`openapi.json`](openapi.json).

| Resource                                            | Methods                                |
| --------------------------------------------------- | -------------------------------------- |
| `/api/scans`                                        | create (start a scan)                  |
| `/api/scans/{id}/run`                               | create (run every check of a scan)     |
| `/api/previews/{id}`                                | read (public; what a PR check found)   |
| `/api/checks`                                       | list                                   |
| `/api/domains`, `/api/domains/{id}`                 | list, create · read, patch, delete     |
| `/api/domains/{id}/reports[/{report_id}]`           | list, create · read                    |
| `/api/users/self`                                   | read, delete                           |
| `/api/users/self/connections[/{grant_id}]`          | list · delete                          |
| `/api/users/self/github`                            | delete (forget the GitHub account)     |
| `/api/users/self/push/subscriptions[/{id}[/tests]]` | create · delete · create (a test)      |
| `/api/push/configuration`                           | read (the key to subscribe with)       |
| `/api/github/syncs`                                 | create (read the installations again)  |
| `/api/sessions`, `/api/sessions/self`               | delete (sign out everywhere, sign out) |

Scanning and the checks are public. Everything else needs the session cookie (`better-auth.session_token`), answers `401` without it and `403` for a change sent from another site, and is scoped to the signed-in person. A scan of a kept domain runs the checks chosen for it in the browser, and the browser saves the outcome as a report; nothing is scanned on a schedule.

## Limits

Two layers, cheapest first. A refused request answers `429` with `Retry-After`.

1. Cloudflare Workers Rate Limiting bindings, checked in the Worker before the app runs. The limits are in `wrangler.jsonc`; which request counts against which binding is in `src/lib/cloudflare/edge/limit/` and `src/domain/http/extras.ts`. They are per Cloudflare location and eventually consistent: a cost guard, not an accounting system.

   | Binding            | Counts                                                        | Per minute |
   | ------------------ | ------------------------------------------------------------- | ---------- |
   | `RL_SCAN`          | starting and running a scan (`POST /api/scans[/{id}/run]`)    | 5          |
   | `RL_API`           | the rest of `/api`, per person                                | 120        |
   | `RL_SITE`          | pages, per address                                            | 300        |
   | `RL_DISCOVERY`     | `/.well-known/*` and other discovery files                    | 120        |
   | `RL_REPORTS`       | `/csp/reports`                                                | 60         |
   | `RL_COVER`         | `/img`, kept from the siblings (Plumbline has no image proxy) | 600        |
   | `RL_AUTH`          | sign-in and OAuth approval flows, per address                 | 30         |
   | `RL_TOKEN`         | `/oauth/token`, per address                                   | 600        |
   | `RL_REGISTER`      | `/oauth/register`, per address                                | 10         |
   | `RL_MCP`           | `/mcp` with a token, per token                                | 300        |
   | `RL_MCP_ANONYMOUS` | `/mcp` without a token, per address                           | 60         |
   | `RL_ADDRESS`       | everything that is not a static file, per address             | 900        |

2. A cooldown in D1: one page (its canonical URL) can be scanned once every five minutes, by anyone (`src/domain/scans/limits/cooldown.ts`). The edge limits stop one visitor from starting many scans; this stops many visitors from hammering one site.

## Local development

All commands go through devbox, from the repository root. The catalogue is built from the hints package, so build the workspaces first:

```sh
devbox run -- npm run build                                  # every workspace's dist/, the hints included
devbox run -- npm run migrate --workspace packages/web       # apply D1 migrations to the local database
devbox run -- npm run build:views --workspace packages/web   # the catalogue and the MCP views
devbox run -- npm run dev --workspace packages/web           # next dev on http://localhost:3737
devbox run -- npm test --workspace packages/web              # jest
devbox run -- npm run lint --workspace packages/web          # eslint
devbox run -- npm run typecheck --workspace packages/web     # tsc --noEmit
devbox run -- npm run cypress:run --workspace packages/web   # end-to-end tests
```

Put the settings listed under [Google setup](#google-setup) in `packages/web/.env` before signing in. Scanning works without the Google settings, but needs `SCAN_SECRET`.

## Deploy

```sh
# one-time per environment
devbox run -- npm exec --workspace packages/web -- wrangler d1 create plumbline-db   # paste the id into wrangler.jsonc
devbox run -- npm exec --workspace packages/web -- wrangler secret put GOOGLE_OAUTH_CLIENT_ID
devbox run -- npm exec --workspace packages/web -- wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET
devbox run -- npm exec --workspace packages/web -- wrangler secret put SESSION_SECRET
devbox run -- npm exec --workspace packages/web -- wrangler secret put SCAN_SECRET

# every release
devbox run -- npm run build
devbox run -- npm run deploy --workspace packages/web   # D1 migrations, opennextjs-cloudflare build, wrangler deploy
```

The custom domain `plumbline.apps.mrida.ng` requires the `apps.mrida.ng` zone on the Cloudflare account. Register `https://plumbline.apps.mrida.ng/api/auth/callback/google` as the Google OAuth redirect URI.

GitHub Actions (`deploy.yml`) builds the workspaces and deploys on pushes to `master`. It needs a `CLOUDFLARE_API_TOKEN` secret and a `CLOUDFLARE_ACCOUNT_ID` variable in the `production` environment.

## Licence

Apache-2.0

## Testing the contract with Schemathesis

`openapi.json` describes the REST contract under `/api` and nothing else, and `test/openapi.test.ts` fails when it and the route files drift apart (every route has an operation and the other way round, every secured operation answers 401 without a session, every error is documented as `application/problem+json`). Every operation can be called by one ordinary signed-in account: there is no administrator role and nothing that needs one. To run the whole contract as that account:

```bash
# Sign in in a browser, copy the value of the better-auth.session_token cookie, then
export PLUMBLINE_SESSION='<the cookie value>'
schemathesis run openapi.json --url https://plumbline.apps.mrida.ng \
  --header "Cookie: better-auth.session_token=$PLUMBLINE_SESSION" \
  --header "Origin: https://plumbline.apps.mrida.ng" \
  --exclude-operation-id createScan
```

`createScan` is left out because the same page can only be scanned once every five minutes, by anyone, and a fuzzer would be refused after the first call. Scans a person starts are signed ids; `createScanFetch` and `createScanProbe` need one, which `createScan` gives.
