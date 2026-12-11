# @primepaw/ui

Primepaw's component library, built from the design system in `design-system/` and the prototype's components. The design system's component bundle is generated from it (see [Design System bundle](#design-system-bundle)).

It is a pnpm workspace package and the Nx project `@primepaw/ui`. `apps/web` and `apps/prototype` both import it. [ADR 0004](../../docs/adr/0004-ui-library.md) records why.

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

Anything that composes these around a domain concept lives in the app that uses it. In the prototype, the request cards, `InboxRow`, `MergeSummary` and `ToolApproval` are in `apps/prototype/src/components/inbox/`. New compositions start in the app and move here later, as their own change, once they have settled and a second screen needs them.

## Commands

Run these inside the dev container (see the root `AGENTS.md`):

```bash
scripts/devcontainer.sh pnpm storybook                              # http://127.0.0.1:6006
scripts/devcontainer.sh pnpm nx run @primepaw/ui:build-storybook    # static build in libs/ui/storybook-static
scripts/devcontainer.sh pnpm nx run @primepaw/ui:build              # library build in libs/ui/dist
scripts/devcontainer.sh pnpm nx run @primepaw/ui:typecheck
scripts/devcontainer.sh pnpm nx run @primepaw/ui:test               # the contrast check, then every story as a test
scripts/devcontainer.sh pnpm design-system                          # rebuilds ../../design-system
```

`build` writes `dist/index.js` (ESM, all dependencies external), `dist/styles.css` (precompiled, with the fonts inlined) and type declarations in `dist/types`. The apps in this repo import the library's source, so they do not need this build.

## Tests

Every story is a test. `pnpm nx run @primepaw/ui:test` runs `vitest run` with Storybook's Vitest addon in headless Chromium (Playwright). Each story must:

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
scripts/devcontainer.sh pnpm exec shadcn add progress --cwd libs/ui
scripts/devcontainer.sh pnpm exec shadcn add @ai-elements/sources --cwd libs/ui
scripts/devcontainer.sh pnpm exec shadcn add button --cwd libs/ui --diff src/components/ui/button.tsx   # compare with upstream
```

Always pass `--cwd libs/ui`. Neither app has a `components.json` of its own: both import everything from `@primepaw/ui`.

- Files land in `src/components/ui` (or `src/components/ai-elements`). New npm dependencies are added to `libs/ui/package.json`.
- Then export the component from `src/index.ts` and write a `*.stories.tsx` next to it.
- The current registry imports `cn` from the [`cn`](https://www.npmjs.com/package/cn) package, not from `@ui/lib/utils`. Components added now will do that and pull in `cn`. Both merge Tailwind classes the same way. Switch the import to `@ui/lib/utils` if you want one helper.
- Some items add CSS variables to `src/styles.css`. Check that diff: a variable set on `:root` there overrides the theme files, which set every token per theme.

## Imports and the `@ui/*` alias

Inside the library, import with `@ui/*` (→ `src/*`), for example `import { cn } from "@ui/lib/utils"`. That's the alias in `components.json`, so CLI output matches the code around it. It resolves through `tsconfig.json` `paths` and the `resolve.alias` in `vite.config.ts`, which Storybook also loads. After `tsc` emits declarations, `scripts/rewrite-dts-aliases.mjs` turns `@ui/` into relative paths so `dist/types` works standalone.

Each app's own alias is `@/` (→ its `src/`). The two don't overlap.

## Using it

`apps/web` and `apps/prototype` depend on it (`"@primepaw/ui": "workspace:*"`) and import everything from `@primepaw/ui`. The package exports its source (`"."` → `src/index.ts`, `"./styles.css"`). With Tailwind v4, import the stylesheet once, in place of your own `@import "tailwindcss"`. It scans the library's sources for class names:

```css
@import "@primepaw/ui/styles.css";
```

Without Tailwind, use the precompiled `libs/ui/dist/styles.css`.

An app that consumes the source also needs the `@ui/*` alias, because the library's files import each other through it. `apps/prototype` sets it in `vite.config.ts` and `tsconfig.json`. `apps/web` sets it in `tsconfig.json`, which its Vite config reads.

Set the theme with `ThemeProvider`, or set `data-theme` and `data-appearance` on `<html>` yourself. Without a `data-theme`, Dark Modern applies.

```tsx
import { Button, ThemeProvider, TooltipProvider } from "@primepaw/ui"

<ThemeProvider>
  <TooltipProvider>
    <Button>Create factory</Button>
  </TooltipProvider>
</ThemeProvider>
```

## Themes

Themes are plain CSS files that set shadcn's tokens, plus a few extras:

- `--success`, `--warning`, `--info` for status colors (`bg-success`, `text-warning`, …)
- `--success-foreground`, `--warning-foreground` for those two colors as text (`text-success-foreground`). They meet 4.5:1 on the background and the sidebar in every theme, which `--success` and `--warning` don't
- `--syntax-*` for code highlighting. Shiki uses a CSS-variables theme (`libs/ui/src/lib/syntax-theme.ts`), so code blocks re-color with the app theme.
- `--radius`, so each theme can set its own corner shape

Included themes: VS Code Dark Modern, VS Code Light Modern, Darcula, One Dark Pro, Nord.

### Adding a theme

Themes live in `libs/ui/src/themes`, so the apps and Storybook share them.

1. Copy `libs/ui/src/themes/nord.css` to `libs/ui/src/themes/<id>.css` and change the selector to `[data-theme="<id>"]` and the values.
2. Import it in `libs/ui/src/themes/index.css`.
3. Add an entry to `libs/ui/src/themes/registry.ts` (label, family, `appearance`, swatch).
4. If it's a **light** theme, add its id to the `light` list in the pre-paint script in `apps/prototype/index.html`.

`ThemeProvider` stores the active theme in `localStorage` (`primepaw.theme`) and applies it as `data-theme` / `data-appearance` on `<html>`. Tailwind's `dark:` variant follows `data-appearance`.

## Design System bundle

The Design System artifact (`design-system/` at the repo root, published at [claude.ai/artifact/5H2XcnffC5FCoSaVbk7TEF](https://claude.ai/artifact/5H2XcnffC5FCoSaVbk7TEF)) runs this library, not a copy of it. `pnpm design-system` (`nx run @primepaw/ui:design-system`) writes:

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

- A version that an app also uses comes from the catalog in `pnpm-workspace.yaml`, so pnpm resolves the apps and the library to the same copies.
- `libs/ui/node_modules` holds pnpm's symlinks. The dev container keeps it in its own volume, like the root `node_modules`.
- The repo compiles with TypeScript 7 (`@typescript/native`, which provides `tsc`). The `typescript` package is TypeScript 6, because Storybook's props tables and `design-system/write-types.mjs` need the TypeScript JS API, which TS 7 doesn't have.
- The Nx targets are the scripts in `package.json`, as [ADR 0002](../../docs/adr/0002-nx.md) sets out.
