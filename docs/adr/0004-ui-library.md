# ADR 0004: The UI library, the prototype, and the design system

- Status: accepted
- Date: 2026-12-11

## Context

The design work lived in a second repo, `randalvance/ade-design`. That repo held the Primepaw design system, a component library with a Storybook, and a prototype of every screen on mock data. This repo held an older design system, Agentic Factory, as `DESIGN.md` and a set of Design-canvas artboards under `docs/prototypes`. The web app copied its own shadcn components into `apps/web/src/components/ui`.

Two repos meant two toolchains, and a component changed in one place did not reach the other. [ADR 0001](0001-stack.md) said a shared package could come "when a second consumer appears". The prototype and the web app are those two consumers.

## Decision

The design repo's content moves into this repo at commit `c0234a29`. The Agentic Factory design system is deleted.

| Concern | Choice |
| --- | --- |
| UI library | `libs/ui`, the package `@primepaw/ui`. It holds the shadcn primitives, the AI Elements chat components, the Primepaw atoms, the five themes, and the stylesheet. `libs/*` joins the workspace list in `pnpm-workspace.yaml`. |
| How apps consume it | As source. The package's `exports` point at `src/`, so there is no build step, and a consumer typechecks the library's files with its own compiler. A consumer adds the `@ui/*` path alias, because the library's files import each other through it. |
| Prototype | `apps/prototype`, the package `@primepaw/prototype`. It runs on mock data only and never calls the server. A new screen is designed there before `apps/web` builds it. |
| Web app | `apps/web` imports its components, themes, and stylesheet from `@primepaw/ui`. It has no `components.json` and no copies of shadcn components. |
| Design system | `design-system/` holds the brand book, `tokens.json`, fonts, icons, and one guideline and one preview per component. It mirrors the published Design System artifact file for file. `pnpm design-system` builds its generated files from `libs/ui`. |
| Nx | Both packages are Nx projects named by their package names, and their `package.json` scripts are the targets, as [ADR 0002](0002-nx.md) sets out. `nx.json` also caches `build` and `build-storybook` and names their output folders. |
| Stories as tests | Storybook 11 with the Vitest addon. Every story renders in headless Chromium, runs its `play` function, and passes axe, once in each of the five themes. |
| Prototype tests | Playwright runs against the prototype's production build, one project per theme, with axe on every page. |
| Shared versions | A version that two or more packages use lives in the pnpm catalog, so the library and its consumers resolve one copy of React, Tailwind, Vite, Vitest, and Playwright. |
| TypeScript | `tsc` is TypeScript 7 everywhere. In `libs/ui` only, the `typescript` package is TypeScript 6 under an alias, and TypeScript 7 is installed as `@typescript/native`. Storybook and `libs/ui/design-system/write-types.mjs` call the compiler's JavaScript API, which TypeScript 7 does not have. ADR 0001 named TypeScript 6 as the fallback for this case. |
| Lint and format | Biome checks `libs/ui` and `apps/prototype` like the rest of the repo. It skips `design-system/`, because those files must match the published artifact byte for byte. The design repo's oxlint config did not move. |

## Consequences

- This ADR replaces two statements in ADR 0001: "There is no shared package", and the row that lists two apps.
- `pnpm test` now needs Chromium. When this was written it ran 990 story tests and 300 prototype tests besides the server tests, and took about 110 seconds on a cold cache in the dev container. CI installs Chromium before the test step.
- `pnpm test` runs the story tests in their own Nx run, before the other tests. In one Nx run with the prototype's tests, one story file failed with "Cannot connect to the server in 60 seconds" in 3 of 8 runs. No other combination failed in 31 runs. The cause is not found, so the split is a measured workaround, and it can go once the cause is fixed.
- CI runs `pnpm design-system` and fails when `design-system/` differs from a fresh build. After a change to a component or a theme, run `pnpm design-system` and commit the output.
- `design-system/components/bundle.js` contains every dependency of the library. A lockfile change that moves a bundled package changes the bundle, and the drift check then asks for a rebuild.
- The library compiles under `tsconfig.base.json`, because `apps/web` typechecks the library's source with its own settings.
- The design system, the library, and the prototype keep the name Primepaw and the prototype's own words, such as workspace, thread, and factory. [`docs/domain.md`](../domain.md) still names everything in the server and the web app. Which name and which words the product uses is an open decision.
- The web app stays dark only. It renders in the library's default theme, Dark Modern, and has no theme switch. The other four themes, one of them light, exist in the library and the prototype.

## Alternatives considered

- **Keep two repos.** The web app would keep its own component copies, and each design change would be ported by hand.
- **Keep the design repo's Nx setup.** It used a `project.json` for the library and the `@nx/oxlint` plugin. ADR 0002 has no `project.json` and no plugin, and ADR 0001 has one linter. The library's targets became `package.json` scripts with no loss.
- **Consume a built library.** The library can build `dist/` with type declarations. The apps would then need a build before every typecheck, and ADR 0001 has no build step.
- **Rename everything to Honeypot during the move.** The name appears on 339 lines of the design repo and in the published artifact. Moving the files unchanged let a script prove the move byte for byte. A rename is a separate change in either direction.
