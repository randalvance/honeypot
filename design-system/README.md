Primepaw is an agentic development environment. You write what you want done, and **Triage** picks the workspace, agent and model and routes the work. The interface is an editor's interface: dense, quiet and theme-able, so the work stays in front and the chrome stays out of the way. It wears the colors of the editor the person already uses (VS Code, JetBrains, One Dark, Nord) instead of a brand palette of its own.

## Content fundamentals

- **Speak to "you"; Primepaw and its agents act in the third person.** "Just describe it. Triage picks the workspace and model…", "Needs your input". Never "I" in product chrome. Agents in a thread may say what they will do next.
- **Sentence case everywhere** except proper nouns and agent names: "New thread", "Add server", "Upload photo", "MCP servers". Tab and column names are single title-case nouns (Plan, Implement, Review).
- **Verbs first on buttons.** Create factory, Add card, Delete agent. Destructive confirmations name the thing in curly quotes: Delete “Reviewer”?
- **Ellipsis (…) for things in progress or waiting**: "Listening…", "Triaging your request…", "Search threads…". Em dashes join clauses: "Ask Triage anything — it picks the workspace, agent and model".
- **Be specific, not chirpy.** Name the file, the count and the next step: "checkout.spec.ts failing 6 times… Routing to Tester." No exclamation marks, no emoji, no "Oops".
- **A request is titled with the ask.** A question or approval is a question you can answer: "Merge the React 19.3 upgrade?", "Who should restore the dropped index on orders?". A blocker is titled with what failed: "The Sentry MCP server is failing". The record of a decision says what you did, in the past tense: "You approved this", "You requested changes", "Retry worked on attempt 2".
- **Code stays code.** Commands, paths, tool names and ticket ids are shown as typed, in mono: `search_ci_runs`, `#1436`, `PAW-84`.
- **Agents have one-word role names** (Triage, Planner, Coder, Reviewer, Tester, Researcher), and each has a one-sentence description of what it does.

## Visual foundations

**Color.** Every value comes from the active theme. Use the semantic tokens only, never a theme's raw hex:
- Surfaces: `background` for the app canvas, `sidebar` for the rail, `card` for raised blocks and the composer, `popover` for menus and dialogs, `muted` for subtle fills, `secondary` for quiet filled controls and the user's chat bubble.
- Text: `foreground` for primary text and `muted-foreground` for metadata, descriptions and placeholders. On any filled control, use its `*-foreground` pair.
- `primary` is the theme's accent. Spend it on one action per view, on checked controls and on focus (`ring`). Never use it for large areas.
- Status: `info` running, `warning` needs input, `success` done or connected, `destructive` error. Always pair the color with a word or icon. For status as text, such as a changed file's name, use `warning-foreground` and `success-foreground`: they meet 4.5:1 where `warning` and `success` don't.
- Entity accents: the ten `entity-*` colors are the one place a person adds color. Use them for workspace and factory icons (glyph on a 20% tint of the same color) and agent avatars (a gradient to 55% black). They are fixed across themes.
- `syntax-*` tokens color code, so code blocks follow the theme. `chart-1`…`chart-5` are for data series.

**Themes.** There are five, set as `data-theme` on `<html>`: Dark Modern (`vscode-dark`, the default), Light Modern (`vscode-light`, the only light theme), Darcula, One Dark Pro and Nord. Each theme also sets its corner radius: 6px base, 4px in Darcula, 8px in Nord. Dark themes put fields on a 30% `input-fill`, with an `input` border. Light Modern uses transparent fields with `border` outlines.

**Type.** Geist Variable for everything, and JetBrains Mono Variable for code. Body UI text is `body`, 14/20. Small print is `caption`, 12/16. The single large headline is `display`, 30/36 semibold with −0.025em tracking, used once on the home screen. Most hierarchy comes from weight (400, 500, 600), not size. Use tabular numbers for counts and times.

**Spacing and layout.** Tailwind's 4px step. Controls are 32px tall (`control-md`); 28px and 24px variants exist for dense rows. Common gaps are 8px between controls and 16px inside cards and sections; turns in a thread and blocks on the home screen are 24px apart. The sidebar is 256px, page headers are 48px, the home column is 672px and the thread column 768px.

**Shape.** Corners derive from the theme radius: controls `radius-lg`, menu items and code `radius-md`, cards, sections, dialogs and kanban columns `radius-xl`, the composer `radius-2xl`, badges `radius-4xl`. Use `radius-full` for avatars, dots, switches, suggestion chips and the composer's round buttons.

**Depth.** Separate surfaces with 1px `border` lines and 10% `foreground` rings, not shadows. Shadows are light: `shadow-xs` on kanban cards and request cards, `shadow-sm` on the composer and active tab, `shadow-md` on menus. Dialogs sit on a 10% black `overlay` with a 4px blur.

**States.** Hover darkens or tints the surface (`muted` at 50%, `accent` in menus, `sidebar-accent` in the rail). Focus sets the border to `ring` with a 3px `ring` halo at 50%. Pressed buttons move 1px down. Disabled controls are 50% opacity. Invalid fields get a `destructive` border with a 3px destructive halo.

**Motion.** Minimal and functional: 150ms color and transform transitions, pulsing dots for anything running, a shimmer sweep for model status, and a spinning loader for actions. Menus and dialogs fade and zoom in from 95% in 100ms. All of it stops under reduced motion.

**Imagery.** None. The interface is text, icons and color fields. Agent photos are optional; without one, an avatar shows initials on the agent's accent color.

## Iconography

Lucide (`lucide-react` 1.70), 24px grid and 2px round strokes, drawn in `currentColor`. Icons are 16px by default, 14px in small buttons and 12px in badges. A person picks a workspace or factory icon from a curated set of 30, listed in the `Icon` component and in the Icons asset group. No emoji, and no second icon family.

There is no logo file yet. The sidebar shows the app mark as Lucide's `workflow` glyph on a 28px `primary` tile beside "Primepaw" in `section-title`, and `public/favicon.svg` is still Vite's default. Until a mark exists, set the name in plain Geist semibold.

## Accessibility notes

All text meets WCAG AA (4.5:1) in every theme, and the component library's tests check that: each story runs in all five themes with axe. To get there the themes depart from the editors in a few places, and each theme file notes the editor's original value:
- `muted-foreground` is brighter in Darcula, One Dark Pro and Nord, and slightly darker in Light Modern.
- Darcula's `primary` is a darker blue so white labels read, and its `sidebar-accent` is JetBrains' inactive selection.
- Some Darcula and Nord syntax, chart and `success` colors are lifted a little.
- Links use `link`, the editors' link color, not `primary`. Text on destructive tints uses `destructive-foreground`.
- `input` is lighter in every dark theme and darker in Light Modern, so control borders and the unchecked switch track reach 3:1 (WCAG 1.4.11). Darcula's `ring` is a brighter blue for the same reason.

Focus borders (`ring`) and control borders (`input`) reach 3:1 on every surface they sit on. axe doesn't check non-text contrast, so `libs/ui/scripts/check-contrast.mjs` does, as part of the library's tests. The 50% focus halo is extra emphasis on top of the solid border and isn't held to 3:1.

Status always carries a word or icon as well as its color. The same holds for the kind of an Inbox item: each is a named icon (Question, Approval, Blocker, Update), and its tint is extra. Every icon-only button has an `aria-label`.

## Using the components

`components/bundle.js` is the real component library, `@primepaw/ui` (`libs/ui` in the primepaw-design repository), built as one script that defines `window.Primepaw`. It runs on React 19, which `components/lib/react.js` and `components/lib/react-dom.js` load first as `window.React` and `window.ReactDOM`. Load tokens.css, then `components/bundle.css` (the library's Tailwind build, themes included), then the scripts.

Everything the library exports is on `window.Primepaw`: the shadcn (radix-nova) primitives, the AI Elements and the Primepaw components, plus `cn`, `themes`, `entityColors` and `iconNames`. Lucide icons are on `Primepaw.Lucide` (`Primepaw.Lucide.PlusIcon`). Components compose the way they do in the app, for example `Select` with `SelectTrigger`, `SelectValue`, `SelectContent` and `SelectItem`; each component's preview shows the parts it needs. Wrap anything with tooltips in `TooltipProvider`, and a sidebar or page header in `SidebarProvider`. Menus, selects, tooltips and dialogs are Radix and render in portals, with keyboard support.

The bundle mirrors the `data-theme` on `<html>` into `data-appearance`, which the library's `dark:` styles use. In an app, use the library's `ThemeProvider` instead.

Don't edit these files here: `pnpm design-system` in the repository rebuilds `components/bundle.js`, `bundle.css`, `index.d.ts` and `lib/`, and refreshes the theme colors, radii and fonts in `tokens.json` from the library's CSS. Usage notes, the type scale, spacing, shadows and sizes in `tokens.json`, this README and the component guidelines are written by hand.

Not synced:
- Tailwind's `calc()` radius scale is resolved to fixed px per theme in `tokens.json`; `bundle.css` carries the real per-theme `--radius`, and it also carries each theme's colors, so a color changed only on this page is overridden by `bundle.css`. Change colors in `libs/ui/src/themes`.
- To stay under the page's 6 MB limit, the bundle's Shiki carries only TypeScript, TSX, JavaScript, JSX, JSON, shell, CSS, YAML and diff (other languages show as plain text), and Mermaid diagrams in messages show their source. The app has both in full.
