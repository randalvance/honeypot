# Honeypot agent guide

Honeypot is an agentic software factory. Work arrives as GitHub issues labeled `epic`, and an epic is done when every box in its "Done when" list passes.

- **Names.** [`docs/domain.md`](docs/domain.md) is the naming contract. Use its terms and data shapes in code, tests, and issues, with no synonyms. When the code changes a shape, update that file in the same PR.
- **Stack.** [ADR 0001](docs/adr/0001-stack.md) records the stack and why each part was chosen. [ADR 0002](docs/adr/0002-nx.md) records how Nx runs the tasks. Read both before you add a dependency or a tool.
- **Commands.** The root `package.json` scripts are the commands. The README's "Develop" section says what each one runs.
- **Design.** [`design-system/README.md`](design-system/README.md) is the brand book. [ADR 0004](docs/adr/0004-ui-library.md) records how the UI library, the prototype, and the design system fit together.

## Environment

- Run every command on the host, from the repo root: `pnpm install` once, then commands such as `pnpm dev` or `pnpm test`. The host needs Node 22.22 or later, `git`, and the pnpm that `packageManager` in `package.json` pins, which `corepack enable pnpm` provides. Node 25 and later do not ship Corepack, so run `npm install -g corepack` first, after `npm uninstall -g pnpm` when npm has a global pnpm.
- After a lockfile change, run `pnpm install`.
- The dev container is optional. `scripts/devcontainer.sh up` starts it and `scripts/devcontainer.sh <command>` runs a command in it. It keeps its own `node_modules` in Docker volumes. The README's "Dev container (optional)" section has the details.
- The dev servers listen on `127.0.0.1`: the web app on 5173, the server on 4317, the prototype on 5190, and Storybook on 6006. `HONEYPOT_DEV_HOST` changes the address that the web app, the prototype, and Storybook listen on, and the dev container sets it to `0.0.0.0`.
- pnpm refuses package versions published less than 7 days ago (`minimumReleaseAge` in `pnpm-workspace.yaml`). Do not lower or bypass it. When an install refuses the latest version, pick the newest version that is old enough.
- Tests and browser tests answer GitHub from `apps/server/test/github-stub.ts`. Only `pnpm dev` talks to the real GitHub API, with `GITHUB_TOKEN` or the `gh` login.
- A real agent runs only inside the operating system's sandbox, which holds it to the folders in its `FolderAccess`. [ADR 0006](docs/adr/0006-agent-folder-limits.md) lists the limits. After you change `apps/server/src/modules/runs/claude.ts` or upgrade the Agent SDK, run `pnpm probe:agent-access`, which needs a Claude login.
- Tests and browser tests run agents with the stub runtime and clone from the local bare repos that the GitHub stub seeds. Only `pnpm dev` runs the Claude Agent SDK, with `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, or the machine's Claude Code login.

## Server rules

- Every write goes through `db.commit((tx) => ({ value, events }))` in `apps/server/src/db.ts`. The callback is synchronous, so async work such as a GitHub call runs before the commit. A commit inside another commit throws.
- A module's store, such as `modules/projects/store.ts`, is the only writer of that module's tables. Routes parse input with `validate` and call the store. Stores throw `ApiError`, and `errorStatus` in `http.ts` maps each error code to its HTTP status.
- To add a table, edit the module's `schema.ts`, run `pnpm nx run @honeypot/server:db:generate`, and commit the migration. `pnpm db:check` fails in CI when a schema change has no migration.
- Event rows are kept forever. To add an event type, add it to `ServerEvent` in `events.ts` and add a stored sample row to `test/event-history.test.ts`; the typecheck requires the row. An existing event type may gain optional fields only.
- The web imports server code only through `@honeypot/server/api` (types only) and `@honeypot/server/events`. Files the web bundles stay free of Node and server-only imports, and the Biome override in `biome.json` lists them.

## Design and UI rules

- `apps/web` and `apps/prototype` import every component, the themes, and the stylesheet from `@primepaw/ui` in `libs/ui`. Neither app has a `components.json`. To add a shadcn component, run `pnpm exec shadcn add <name> --cwd libs/ui`, then change its `cn` import to `@ui/lib/utils`.
- The library holds atomic parts only. A library component takes plain values and callbacks and knows no domain concept, such as a run, an agent, or a thread. A component that composes parts around a domain concept lives in the app that uses it.
- Inside the library, import with the `@ui/*` alias. Export each new component from `libs/ui/src/index.ts` and put a `*.stories.tsx` next to it, with a `play` function when a person interacts with it. [`libs/ui/README.md`](libs/ui/README.md) has the details.
- Every story is a test. It renders, runs its `play` function, and passes axe in each of the five themes. When axe fails, fix the component, the story, or the theme token. Do not switch the rule off.
- `apps/prototype` is for design only. It mocks every piece of data in `apps/prototype/src/data/` and never calls the server or a real service. Design a new screen there first, then build it in `apps/web`. Add each new prototype route to `apps/prototype/e2e/pages.a11y.spec.ts`.
- `design-system/` mirrors the published Design System artifact. Do not edit its `components/bundle.js`, `components/bundle.css`, `components/index.d.ts`, `components/lib/`, `tokens.css`, or the theme colors and radii in `tokens.json`. After you change a component or a theme, run `pnpm design-system` and commit the output. CI fails when the committed files differ from a fresh build. Publish with the `design-sync` skill.
- The design system, the library, and the prototype use the name Primepaw and the prototype's own words, such as workspace, thread, and factory. Those words are not domain terms. `docs/domain.md` still names everything in `apps/server` and `apps/web`.
- In `libs/ui`, `tsc` is TypeScript 7 and the `typescript` package is TypeScript 6, because Storybook and `libs/ui/design-system/write-types.mjs` need the compiler's JavaScript API. Keep both entries in its `package.json`.

## Tests

- A test drives the code through its public API (HTTP, the event stream, or the UI) and asserts what a user can observe. Server tests start a real server with `startFresh` from `test/support.ts` on a temp database.
- Before you keep a new test, break the behavior it covers, watch it fail, and restore the code.
- An agent asks before it edits a file or runs a command ([ADR 0007](docs/adr/0007-agent-permissions.md)). A test that is not about permissions sets the level first with `allowEdits` from `test/support.ts` or `e2e/fixtures.ts`.
- The browser tests in `e2e/` start and restart the real server process through the fixture in `e2e/fixtures.ts`. Vite runs on port 5273 and the server on 4417, so they can run beside `pnpm dev`.
- `pnpm test` also runs the library's stories and the prototype's Playwright tests in `apps/prototype/e2e/`. Both run in headless Chromium, which `pnpm exec playwright install chromium` installs.

## Code and changes

- Write a comment only for a reason the code cannot show.
- Before you commit, run `pnpm lint`, `pnpm typecheck`, `pnpm db:check`, `pnpm test`, and `pnpm smoke`. Each commit passes all five.
- Work on a branch, use Conventional Commit subjects, and open a PR against `main`. The repo owner reviews and merges.
