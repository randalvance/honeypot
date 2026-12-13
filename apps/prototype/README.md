# The Primepaw prototype

A prototype of every Primepaw screen, on mock data. A screen is worked out here before `apps/web` builds it. [ADR 0004](../../docs/adr/0004-ui-library.md) says how the prototype fits with the UI library and the design system.

The prototype is a Vite and React app. It imports every component, the themes, and the stylesheet from [`@primepaw/ui`](../../libs/ui/README.md), and composes them into its own domain components under `src/components/`.

## Run it

Run these inside the dev container, as the root `AGENTS.md` says:

```bash
scripts/devcontainer.sh pnpm prototype                               # http://localhost:5180
scripts/devcontainer.sh pnpm nx run @primepaw/prototype:typecheck
scripts/devcontainer.sh pnpm nx run @primepaw/prototype:test         # builds, then runs e2e/ in five themes
```

## Mock every piece of data

This app is for designing the Primepaw UI, not for building the real product. Don't connect it to the Honeypot server or to real services, APIs, models or databases. When a screen needs data, mock it.

- Put mock data in `src/data/`. Make it realistic: plausible names, lengths, counts, timestamps, errors and empty states, so the design holds up against what real data will look like.
- A backend is allowed when a design needs one, for example to exercise real network requests, latency or server-sent events. It must only serve mock data.
- Simulate integration patterns faithfully, with mocked content. Stream mocked tokens at a realistic pace, return mocked tool calls, and add latency, loading, partial, retry, cancel and error states where the real integration would have them.
- Prioritize interactivity. Every control should behave the way it will once real data is connected: state updates, optimistic updates, pagination, filtering, streaming and failure handling. A static mock that only looks right isn't enough.

## Layout

Paths are relative to `apps/prototype`.

| Path | What |
| --- | --- |
| `src/App.tsx` | Shell and route switch (home, thread, inbox, workspaces, agents, factories), and the toast region |
| `src/lib/router.ts` | Hash router: `#/`, `#/t/:id`, `#/inbox[/:tab[/:id]]`, `#/factories/:id[/:cardId]`, and settings at `#/settings[/workspaces|agents|skills|mcp/:id]` |
| `src/components/app-sidebar.tsx` | Main mode: new thread, Inbox (with its count), factories, threads. Settings mode: General, Workspaces, Agents, Skills, MCP servers |
| `src/components/chat/` | Triage home, composer (prompt + mic + send only), message list |
| `src/components/thread/` | The thread screen: the tab strip (Conversation plus open files), the sidebar with its Files view (tree, filter, Changed) and its Git view (worktree, pull requests, changes, commits), a file tab, a diff tab, the file actions and the path and pull request links in a conversation |
| `src/components/inbox/` | The request cards (`RequestCard`, `QuestionCard`, `ApprovalCard`, `BlockerCard`), `MergeSummary`, `ToolApproval` and `InboxRow`, and `RequestView`, which renders one request as its card and wires it to the store. Inbox and the message list both use it |
| `src/components/add-workspace/` | The New workspace dialog: one field for a Git URL or a folder path, the checks and previews behind it, the clone progress and the step that adds the workspace |
| `src/components/manage/` | App editors: agent photo editor, skills/MCP checklists, memory, list+editor layout, used-by, confirm delete |
| `src/pages/` | Inbox, Factories (Kanban) and the settings pages: General (appearance, default editor, shortcuts), Workspaces, Agents, Skills, MCP servers |
| `src/data/mock.ts` | Seed workspaces, agents, factories, threads; skill/MCP/model catalogs; canned Triage replies |
| `src/data/inbox.ts` | Seed Inbox items of every kind, the items that arrive on timers, and what agents say after you decide |
| `src/data/files.ts`, `files-content.ts` | Mock folders on disk for each workspace and worktree, with the calls a real one would need (list a folder, read a file, search, what changed, watch), their latency and scripted failures, and an agent that keeps writing in one thread |
| `src/data/files-store.tsx` | What each thread remembers about its tabs and tree, the sidebar's width and view, the default editor, and the folders and files loaded so far, refreshed as agents write |
| `src/data/git.ts` | A mock Git and GitHub over the same folders: a repo's status and commits, one file's diff, and the pull requests raised from a branch, with latency, scripted failures, a repo GitHub isn't connected for, a folder that isn't a repo, and a pull request whose checks and review arrive while you watch |
| `src/data/git-store.tsx` | The Git status, pull requests and diffs loaded so far, refreshed as agents write and as GitHub reports, the diff layout and folded sections shared by every thread, and which threads have pull request news |
| `src/data/workspace-sources.ts` | The sources of a new workspace: the repos the GitHub account can see, a few public ones, the folders on this machine, and the calls that check a repo, a folder and a clone folder and that clone or `git init`, with latency and scripted failures (a private repo you can't read, a host that times out once, a clone that drops its connection once) |
| `src/data/store.tsx` | In-memory store (CRUD per collection), simulated streaming, and the Inbox lifecycle: decide, undo, send, retry, withdraw |

App components have no stories. Test what they do with Playwright in `e2e/`.

## Accessibility tests

The tests in `e2e/` run in all five themes, as one Playwright project per theme, because contrast depends on the theme's colors:

- **App components**: `e2e/inbox.spec.ts` (Playwright) uses the request cards and the Inbox row on the mock items: answering, requesting changes, undo, a failed send, retry.
- **Pages**: `e2e/pages.a11y.spec.ts` (Playwright) opens each page of the app's production build and runs axe on it, which adds the page-level rules (one `h1`, landmarks, heading order, unique ids). Add a page to its list when you add a route. The Nx target builds first. To run one theme after a build, run `pnpm exec playwright test --project nord` from `apps/prototype`. A failing test attaches the full axe results.

Fix what fails rather than switching rules off.

## Concepts

- **Triage**: the home composer is just a prompt. Triage picks the workspace, agent and model.
- **Thread files**: a thread shows its worktree if an agent made one, and otherwise the folders of its workspace. They are read-only. The sidebar button at the end of the thread header opens the sidebar on the right (a sheet below 1024px, which closes when you open something from it); it stays disabled until Triage has picked a workspace. A row of icons at its top switches between **Files** and **Git**, and the view, the width and whether it is open carry across threads. The tab strip under the header is always there: Conversation is its first tab and can't be closed, and each file you open is another. A click in the tree previews a file in one reusable tab (italic) and a double-click keeps it. A path in a message or a tool call opens a kept tab. Changed files are marked A or M, and **Changed** narrows the tree to them, deleted ones included. The tree and an open file update as agents write. A tab shows a dot when it changed while you were elsewhere, and Conversation shows "Needs you" while a request is open. Each thread remembers its tabs, their order and its open folders until you reload. A link from Inbox always lands on Conversation.
- **Thread Git view**: the second view of the sidebar shows what Git and GitHub say about the thread's work. It never commits, pushes or merges. Its sections fold, and stay folded in every thread: **Worktree** (path, branch, base, ahead and behind, with Copy and Open in your editor or on GitHub), **Pull requests** (only those raised from the thread's branch, each with its state, review, checks and size), **Changes** (uncommitted, then committed on the branch) and **Commits** (the latest few, each unfolding to its files). A workspace with several folders gets one group per folder, and a folder that isn't a repo says so. Pull requests can fail to load (Retry) or be out of reach because GitHub isn't connected (a link to Settings). The view updates as agents write and as checks and reviews arrive; the Git icon and the sidebar button show a dot when a pull request was opened, finished its checks or got a review while you weren't looking. "PR #1452" in a message or under a tool call opens the Git view at that pull request when it belongs to the thread.
- **Diff tabs**: a changed file or a file in a commit opens its diff in a tab of its own, apart from the file's tab: a click previews, a double-click keeps. The header names what is compared ("Working tree vs HEAD", "fix/flaky-checkout vs main", "Commit 71f3ac8"). Unified or split is one choice for every diff tab. Added, deleted, renamed, picture, binary and large files ("Load anyway") each have their own state, as do loading and failing (Retry). An open diff of uncommitted work updates in place and its tab gets the "Changed since you looked" dot. **View Changes** on a changed file (its row menu, its tab menu, the file's header) opens its diff; **View File** on a diff goes back.
- **Inbox** (`⌘I`): the one place to see what agents need from you and what they finished. "Needs you" lists questions, approvals and blockers, longest wait first. "Updates" lists outcomes (finished, merged, recovered, paused), one row per source. "Done" is the record of what you decided. An Inbox item and the card in its thread are the same request: deciding in either place settles both. Every decision can be undone for five seconds before it reaches the agent. Factory cards show "Needs you" or "Stopped" and link to the item.
- **Settings** (`⌘,`, `Esc` to leave): General (theme, default editor and shortcuts) plus Workspaces, Agents, Skills and MCP servers.
- **New workspace** (`#/settings/workspaces/new`): a workspace starts from a Git repo, which is cloned onto this machine, or from a folder already here. Pasting a repo looks it up, suggests a clone folder and a branch, and says when that folder already holds the repo ("Use it"). Picking a folder reads its Git state and says what agents can and can't do there: uncommitted changes, no remote, not a repo (with `git init`), or another workspace already using it. The name, icon and tracker come from the source. A clone shows its progress and can be cancelled or retried.
- **Workspaces**: icon, folders, instructions, linked tracker (GitHub Issues, Jira, Linear), skills, MCP servers and memory.
- **Agents**: photo, name, description, default model, system prompt, skills, MCP servers and memory. These use the same editor components as workspaces.
- **Skills**: name, description and SKILL.md instructions (edit and preview). Built-in skills are read-only; duplicate one to customize it.
- **MCP servers**: stdio command and args or an HTTP URL, env vars or headers (with secrets masked), on/off switch, connection status, discovered tools and the equivalent `mcp.json`. Deleting a skill or server unlinks it from every workspace and agent.
- **Factories**: a Kanban board (Todo → Plan → Implement → Review → Test → Merge) tied to a workspace, with an icon, a name and an on/off switch.

## Themes

The themes live in the library. [`libs/ui/README.md`](../../libs/ui/README.md#themes) lists them and says how to add one. The active theme is stored in `localStorage` (`primepaw.theme`) and applied as `data-theme` and `data-appearance` on `<html>`. The script in `index.html` applies it before the first paint.
