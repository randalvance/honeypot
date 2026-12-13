# Honeypot agent guide

Honeypot is an agentic software factory. Work arrives as GitHub issues labeled `epic`, and an epic is done when every box in its "Done when" list passes.

- **Names.** [`docs/domain.md`](docs/domain.md) is the naming contract. Use its terms and data shapes in code, tests, and issues, with no synonyms. When the code changes a shape, update that file in the same PR.
- **Stack.** [ADR 0001](docs/adr/0001-stack.md) records the stack and why each part was chosen. [ADR 0002](docs/adr/0002-nx.md) records how Nx runs the tasks. Read both before you add a dependency or a tool.
- **Commands.** The root `package.json` scripts are the commands. The README's "Develop" section says what each one runs.
- **Design.** [`design-system/README.md`](design-system/README.md) is the brand book. [ADR 0004](docs/adr/0004-ui-library.md) records how the UI library, the prototype, and the design system fit together.

## Environment

- Run every command inside the dev container, through the devcontainer CLI on the active Docker context. Start the container with `scripts/devcontainer.sh up`, then run each command as `scripts/devcontainer.sh <command>`, such as `scripts/devcontainer.sh pnpm test` or `scripts/devcontainer.sh git commit`. Only `scripts/devcontainer.sh` itself and Docker housekeeping run on the host.
- `scripts/devcontainer.sh` passes in `GITHUB_TOKEN` (or the host's `gh` login) and your git name and email, so `gh`, `git commit`, and `git push` work inside the container.
- The container keeps its own `node_modules` and pnpm store in Docker volumes, so the host's `node_modules` stays untouched. After a lockfile change, run `scripts/devcontainer.sh pnpm install`.
- pnpm refuses package versions published less than 7 days ago (`minimumReleaseAge`). When an install refuses the latest version, pick the newest version that is old enough.
- Tests and browser tests answer GitHub from `apps/server/test/github-stub.ts`. Only `pnpm dev` talks to the real GitHub API, with `GITHUB_TOKEN` or the `gh` login.
- Tests and browser tests run minions with the stub runtime and clone from the local bare repos that the GitHub stub seeds. Only `pnpm dev` runs the Claude Agent SDK, with `ANTHROPIC_API_KEY`.

## Server rules

- Every write goes through `db.commit((tx) => ({ value, events }))` in `apps/server/src/db.ts`. The callback is synchronous, so async work such as a GitHub call runs before the commit. A commit inside another commit throws.
- A module's store, such as `modules/projects/store.ts`, is the only writer of that module's tables. Routes parse input with `validate` and call the store. Stores throw `ApiError`, and `errorStatus` in `http.ts` maps each error code to its HTTP status.
- To add a table, edit the module's `schema.ts`, run `pnpm nx run @honeypot/server:db:generate`, and commit the migration. `pnpm db:check` fails in CI when a schema change has no migration.
- Event rows are kept forever. To add an event type, add it to `ServerEvent` in `events.ts` and add a stored sample row to `test/event-history.test.ts`; the typecheck requires the row. An existing event type may gain optional fields only.
- The web imports server code only through `@honeypot/server/api` (types only) and `@honeypot/server/events`. Files the web bundles stay free of Node and server-only imports, and the Biome override in `biome.json` lists them.

## Design and UI rules

- `apps/web` and `apps/prototype` import every component, the themes, and the stylesheet from `@primepaw/ui` in `libs/ui`. Neither app has a `components.json`. To add a shadcn component, run `scripts/devcontainer.sh pnpm exec shadcn add <name> --cwd libs/ui`, then change its `cn` import to `@ui/lib/utils`.
- The library holds atomic parts only. A library component takes plain values and callbacks and knows no domain concept, such as a run, a minion, or a thread. A component that composes parts around a domain concept lives in the app that uses it.
- Inside the library, import with the `@ui/*` alias. Export each new component from `libs/ui/src/index.ts` and put a `*.stories.tsx` next to it, with a `play` function when a person interacts with it. [`libs/ui/README.md`](libs/ui/README.md) has the details.
- Every story is a test. It renders, runs its `play` function, and passes axe in each of the five themes. When axe fails, fix the component, the story, or the theme token. Do not switch the rule off.
- `apps/prototype` is for design only. It mocks every piece of data in `apps/prototype/src/data/` and never calls the server or a real service. Design a new screen there first, then build it in `apps/web`. Add each new prototype route to `apps/prototype/e2e/pages.a11y.spec.ts`.
- `design-system/` mirrors the published Design System artifact. Do not edit its `components/bundle.js`, `components/bundle.css`, `components/index.d.ts`, `components/lib/`, `tokens.css`, or the theme colors and radii in `tokens.json`. After you change a component or a theme, run `pnpm design-system` and commit the output. CI fails when the committed files differ from a fresh build. Publish with the `design-sync` skill.
- The design system, the library, and the prototype use the name Primepaw and the prototype's own words, such as workspace, thread, and factory. Those words are not domain terms. `docs/domain.md` still names everything in `apps/server` and `apps/web`.
- In `libs/ui`, `tsc` is TypeScript 7 and the `typescript` package is TypeScript 6, because Storybook and `libs/ui/design-system/write-types.mjs` need the compiler's JavaScript API. Keep both entries in its `package.json`.

## Tests

- A test drives the code through its public API (HTTP, the event stream, or the UI) and asserts what a user can observe. Server tests start a real server with `startFresh` from `test/support.ts` on a temp database.
- Before you keep a new test, break the behavior it covers, watch it fail, and restore the code.
- The browser tests in `e2e/` start and restart the real server process through the fixture in `e2e/fixtures.ts`. Vite runs on port 5273 and the server on 4417, so they can run beside `pnpm dev`.
- `pnpm test` also runs the library's stories and the prototype's Playwright tests in `apps/prototype/e2e/`. Both run in headless Chromium, which the dev container installs.

## Code and changes

- Write a comment only for a reason the code cannot show.
- Before you commit, run `pnpm lint`, `pnpm typecheck`, `pnpm db:check`, `pnpm test`, and `pnpm smoke`. Each commit passes all five.
- Work on a branch, use Conventional Commit subjects, and open a PR against `main`. The repo owner reviews and merges.
