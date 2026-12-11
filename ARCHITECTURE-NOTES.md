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
