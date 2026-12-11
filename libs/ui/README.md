# @primepaw/ui

Primepaw's component library, built from the design system in `design-system/` and the prototype's components. The design system's component bundle is generated from it (see [Design System bundle](#design-system-bundle)).

It's a pnpm workspace package (`@primepaw/ui`) and an Nx project (`ui`).

| Folder | What |
| --- | --- |
| `src/components/ui` | shadcn primitives (Radix, `radix-nova` style): button, input, select, tabs, dialog, menus, sidebar, … |
| `src/components/ai-elements` | AI Elements: message, conversation, prompt input, reasoning, tool, code block, shimmer, suggestion |
| `src/components/primepaw` | Primepaw's own atoms: `Icon`, `EntityIcon`/`IconPicker`, `AgentAvatar`, `StatusDot`, `Section`, `PageHeader`, `AppMark`, `KanbanCard`/`KanbanColumn`/`KanbanAddCard`, `TabStrip` (document tabs), `FileTree`, `FileView`, `DiffView`, `DiffStat`, `CheckList`/`CheckRow`, `BranchRef`, `FileTypeGlyph`, `ResizeHandle`, `MenuActionItems`, `ThemeProvider` |
| `src/themes` | The five themes (CSS) and the theme registry |
| `src/styles.css` | Tailwind v4 + tokens + themes + fonts. The one stylesheet to import |
| `src/base.css` | `styles.css` without the font files, for hosts that declare the fonts themselves |
| `src/stories` | Foundations (colors, type, shape, icons), patterns and story fixtures |
| `design-system/` | Builds the Design System artifact's files in the repo's `design-system/` from this library |

Every component has a `*.stories.tsx` next to it.

## What belongs here

Atomic parts only. A component belongs in this library when it takes plain values and callbacks, knows no Primepaw domain concept (thread, agent, inbox, request, pull request, worktree), and could be used on a screen that doesn't exist yet. Size isn't the test: `FileTree` and `TabStrip` are large and generic.

Anything that composes these around a domain concept lives in the app, under `src/components/<area>/`. The request cards, `InboxRow`, `MergeSummary` and `ToolApproval` are there, in `src/components/inbox/`. New compositions start in the app and move here later, as their own change, once they have settled and a second screen needs them.

## Commands

Run these inside the dev container (see `AGENTS.md`):

```bash
devcontainer exec --workspace-folder . pnpm storybook          # nx run ui:storybook → http://localhost:6006
devcontainer exec --workspace-folder . pnpm build-storybook    # static build → libs/ui/storybook-static
devcontainer exec --workspace-folder . pnpm build:ui           # library → libs/ui/dist
devcontainer exec --workspace-folder . pnpm exec nx run ui:typecheck
devcontainer exec --workspace-folder . pnpm exec nx run ui:test       # every story as a test (or: pnpm test)
devcontainer exec --workspace-folder . pnpm design-system      # nx run ui:design-system → ../../design-system
```

`build` writes `dist/index.js` (ESM, all dependencies external), `dist/styles.css` (precompiled, with the fonts inlined) and type declarations in `dist/types`. Outputs stay inside `libs/ui`, because the app builds into the root `dist/` and empties it first.

## Tests

Every story is a test. `nx run ui:test` runs `vitest run` with Storybook's Vitest addon in headless Chromium (Playwright). Each story must:

1. **Render** without throwing.
2. **Pass its `play` function**, if it has one. Interactive stories have them: clicking Button, Checkbox and Switch; switching Tabs; opening and closing Dialog and DropdownMenu; submitting PromptInput; picking in IconPicker; adding a card to the Kanban board; expanding Reasoning; undoing from a toast; closing, reordering and using the menu of a TabStrip; opening folders, moving by keyboard and using the row menu of a FileTree; switching a Markdown FileView to its source; opening a fold and switching the layout of a DiffView; resizing with ResizeHandle; opening a ContextMenu.
3. **Pass the axe accessibility checks.** `a11y.test` is `"error"` in `.storybook/preview.tsx`, so a violation fails the test.

The checks run in all five themes (see below). In Storybook, the Testing widget in the sidebar runs the same tests, and the Accessibility panel shows violations for whichever theme you've picked.

Write a `play` function for anything a person interacts with. Use `screen` from `storybook/test` for content rendered in a portal (dialogs, menus, popovers), and `waitFor` before `toBeVisible` on anything that animates in.

Every story runs once per theme, as the Vitest projects `storybook:<theme id>`, because contrast depends on the theme's colors. Run one theme with `pnpm exec vitest run --project storybook:nord` from `libs/ui`.

axe checks text contrast only. Before the stories, the `test` target runs `scripts/check-contrast.mjs`, which checks non-text contrast (3:1) in every theme file: the `ring` focus border and the `input` control border against each surface they sit on. If you change a theme's `ring`, `input` or a surface color, run it with `node scripts/check-contrast.mjs` from `libs/ui`.

When an axe rule fails, fix the component, the story or the theme token. Switch off a rule only when the markup isn't ours, and only for that story, with the reason next to it:

```ts
import { skipA11yRules } from "@ui/stories/a11y"

export const Palette: Story = {
  // cmdk puts group wrappers and separators inside its role="listbox". Upstream markup.
  parameters: skipA11yRules("aria-required-children"),
}
```

Current exemptions:

| Rule | Stories | Why |
| --- | --- | --- |
| `color-contrast` | Kanban Dragging | The dragged card is faded to 40% on purpose. |
| `aria-required-children` | Command Palette | cmdk's listbox markup. |
| `scrollable-region-focusable` | Message Assistant | Streamdown's code block has no `tabindex`. |

## Adding shadcn components

`libs/ui/components.json` points the shadcn CLI at this library. Pass `--cwd libs/ui`:

```bash
devcontainer exec --workspace-folder . pnpm exec shadcn add progress --cwd libs/ui
devcontainer exec --workspace-folder . pnpm exec shadcn add @ai-elements/sources --cwd libs/ui
devcontainer exec --workspace-folder . pnpm exec shadcn add button --cwd libs/ui --diff src/components/ui/button.tsx   # compare with upstream
```

Always pass `--cwd libs/ui`. The app has no `components.json` of its own: it imports everything from `@primepaw/ui`.

- Files land in `src/components/ui` (or `src/components/ai-elements`). New npm dependencies are added to `libs/ui/package.json`.
- Then export the component from `src/index.ts` and write a `*.stories.tsx` next to it.
- The current registry imports `cn` from the [`cn`](https://www.npmjs.com/package/cn) package, not from `@ui/lib/utils`. Components added now will do that and pull in `cn`. Both merge Tailwind classes the same way. Switch the import to `@ui/lib/utils` if you want one helper.
- Some items add CSS variables to `src/styles.css`. Check that diff: a variable set on `:root` there overrides the theme files, which set every token per theme.

## Imports and the `@ui/*` alias

Inside the library, import with `@ui/*` (→ `src/*`), for example `import { cn } from "@ui/lib/utils"`. That's the alias in `components.json`, so CLI output matches the code around it. It resolves through `tsconfig.json` `paths` and the `resolve.alias` in `vite.config.ts`, which Storybook also loads. After `tsc` emits declarations, `scripts/rewrite-dts-aliases.mjs` turns `@ui/` into relative paths so `dist/types` works standalone.

The app's alias is `@/` (→ the root `src/`). The two don't overlap.

## Using it

The app at the repo root depends on it (`"@primepaw/ui": "workspace:*"`) and imports everything from `@primepaw/ui`. The package exports its source (`"."` → `src/index.ts`, `"./styles.css"`). With Tailwind v4, import the stylesheet once, in place of your own `@import "tailwindcss"`. It scans the library's sources for class names:

```css
@import "@primepaw/ui/styles.css";
```

Without Tailwind, use the precompiled `libs/ui/dist/styles.css`.

A Vite app that consumes the source also needs the `@ui/` alias (`{ find: /^@ui\//, replacement: "<repo>/libs/ui/src/" }`).

Set the theme with `ThemeProvider`, or set `data-theme` and `data-appearance` on `<html>` yourself. Without a `data-theme`, Dark Modern applies.

```tsx
import { Button, ThemeProvider, TooltipProvider } from "@primepaw/ui"

<ThemeProvider>
  <TooltipProvider>
    <Button>Create factory</Button>
  </TooltipProvider>
</ThemeProvider>
```

## Design System bundle

The Design System artifact (`design-system/` at the repo root, published at [claude.ai/artifact/5H2XcnffC5FCoSaVbk7TEF](https://claude.ai/artifact/5H2XcnffC5FCoSaVbk7TEF)) runs this library, not a copy of it. `pnpm design-system` (`nx run ui:design-system`) writes:

| File | From |
| --- | --- |
| `components/bundle.js` | `design-system/entry.ts`: every export of `src/index.ts`, plus lucide-react as `Lucide`, as one classic script assigning `window.Primepaw` |
| `components/bundle.css` | `design-system/bundle.css`: `src/base.css` compiled by Tailwind, scanning `src` and the previews |
| `components/lib/react.js`, `react-dom.js` | React 19 as `window.React` and `window.ReactDOM` (React 19 ships no UMD build) |
| `components/index.d.ts` | `design-system/write-types.mjs`: each component's own props, read with the TypeScript 6 API |
| `tokens.json` (colors, radii, `meta`), `fonts/` | `design-system/sync-tokens.mjs`: the theme CSS and `@fontsource-variable` |
| `tokens.css` | `design-system/tokens-css.mjs`: `tokens.json` compiled the way the page would. The artifact is read-only (`"editing": "code"`), so the page never writes it |

It then renders every `components/<Name>/preview.html` in headless Chromium (`design-system/check.mjs`) and fails on a script error or an empty preview. Pass `--theme <id>` or `--screenshots <dir>` to `node design-system/check.mjs` to check another theme or look at the output.

- The page caps `bundle.js` at 6 MB. Two stand-ins in `design-system/shims` keep it at about 3 MB: Shiki with nine languages on its JavaScript regex engine, and a Mermaid that shows a diagram's source. The app and `dist/` use the real packages.
- Previews, component guidelines (`components/<Name>/README.md`), the brand book and token usage notes are written by hand. `design-system/components.json` lists the components that get a card, in page order, with their source files.
- After a run, commit and publish with the `design-sync` skill (`.claude/skills/design-sync/SKILL.md`, or `/design-sync` in Claude Code). The canvas is read-only: change the design system here, never on the page.

## Notes

- Dependency versions match the root `package.json`, so pnpm resolves the app and the library to the same copies. Keep them in step when you upgrade.
- `libs/ui/node_modules` holds pnpm's symlinks. The dev container keeps it in its own volume, like the root `node_modules`.
- The repo compiles with TypeScript 7 (`@typescript/native`, which provides `tsc`). The `typescript` package is TypeScript 6, because Storybook's props tables and Nx plugins need the TypeScript JS API, which TS 7 doesn't have.
- Nx targets are in `project.json` (`nx:run-commands`). `@nx/vite` isn't used because its project inference fails without the TS JS API.
