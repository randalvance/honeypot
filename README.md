# Honeypot

Honeypot is an agentic software factory, called the dark factory. You give the companion a task. The companion picks a playbook for the task, and a workflow of agents does the work, handing it from step to step.

Honeypot is early in development. The plan is a set of GitHub issues with the `epic` label.

[The domain model](docs/domain.md) defines every term above and the data shape behind it.

The design lives in this repo too. [The Primepaw design system](design-system/README.md) is the brand book, the tokens, and a guideline for each component. [`libs/ui`](libs/ui/README.md) is the component library with its Storybook, and [`apps/prototype`](apps/prototype/README.md) is a prototype of every screen on mock data. [ADR 0004](docs/adr/0004-ui-library.md) says how the three fit together.

## Develop

You need Node 22.22 or later (`.nvmrc` names the major version), `git`, and the pnpm version that the `packageManager` field in `package.json` pins. Corepack provides that pnpm: run `corepack enable pnpm` once. Node 24 and earlier ship Corepack. Node 25 and later do not, so run `npm install -g corepack` first. That install fails when npm already has a global pnpm, so run `npm uninstall -g pnpm` before it. `better-sqlite3` is a native module. When it has no prebuilt binary for your Node version, the install compiles it, which on macOS needs the Xcode Command Line Tools. The stack and its reasons are in [ADR 0001](docs/adr/0001-stack.md).

Run every command from the repo root, on your own machine:

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts the web app on `http://localhost:5173` and the server on `http://127.0.0.1:4317`. The web app sends `/api` requests to the server. Set `HONEYPOT_WEB_PORT` in your shell to move the web app, and edit `HONEYPOT_PORT` in the root `.env` to move the server. The web app, the prototype, and Storybook listen on `127.0.0.1` only. Set `HONEYPOT_DEV_HOST=0.0.0.0` to reach them from another machine. The tests need Chromium, which `pnpm exec playwright install chromium` downloads once.

`pnpm-workspace.yaml` sets `minimumReleaseAge` to 10080 minutes, so pnpm refuses a package version published less than 7 days ago. Do not lower it.

The development database is `apps/server/.data/honeypot.db`. Set `HONEYPOT_DB_PATH` to use a different file. Agent profiles pick skills from the skills library, a `skills` folder next to the database that holds one Agent Skills folder per skill. Set `HONEYPOT_SKILLS_DIR` to use a different folder. The server checks each project repo against GitHub with `GITHUB_TOKEN`, or with `gh auth token` when that is unset. Set `GITHUB_API_URL` for GitHub Enterprise. A board's **Sync now** reads the open issues of its projects' GitHub repos with the same token, and never writes to GitHub. A board puts each issue in a column by its labels, which the board's settings name, and a closed issue in Done. The token must be able to read those repos' issues. When GitHub rejects the token, the server reads `GITHUB_TOKEN` or `gh auth token` again, so `gh auth login` fixes a failed sync without a restart. [ADR 0005](docs/adr/0005-board-and-issue-sync.md) says how boards and the issue sync work.

A run clones its project repo into a `workspace` folder next to the database and works in its own git worktree and branch there. Set `HONEYPOT_WORKSPACE_DIR` to use a different folder. Repos clone from `https://github.com`. Set `GITHUB_SERVER_URL` for GitHub Enterprise. Runs and multi-turn chats use the Claude Agent SDK, which accepts either `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN`, and the server reads them from the shell that runs `pnpm dev`. With neither set, runs and chats use the Claude Code login on this machine and keep their session files in its config folder, so sign in once with `claude`. A chat resumes only under the sign-in it started with. Set `HONEYPOT_CLAUDE_PATH` to use a custom Claude Code binary. Both runs and chats stream text, reasoning, and tool calls over `/api/events` as `run.part` and `chat.part`, and chats resume their Claude session across follow-up turns. Set `HONEYPOT_RUNTIME=stub` to run agents and chats with the stub the tests use. [ADR 0003](docs/adr/0003-agent-runtime.md) says how runs and chats work.

An agent reaches only its own folders. A chat writes its own working folder and reads its project's folder. A run reads and writes its worktree. The operating system's sandbox holds the agent's commands to those folders, and Honeypot checks each call of the agent's file tools. Nothing else in your home folder is open to an agent, and its commands have no network access. macOS has the sandbox built in. Linux needs `bubblewrap` and `socat`. Without the sandbox, a run or a chat fails at its start and names what is missing. [ADR 0006](docs/adr/0006-agent-folder-limits.md) lists the limits and what they leave open.

Inside those limits, an agent asks before it acts. Each agent, and the companion, has a level for each kind of action: Allow, Ask, or Deny. Reading files, the board tools, and git commits start at Allow. Editing files, running commands, and tools of an MCP server start at Ask. The network is always Deny. When an agent asks, its chat or run shows the action and waits for you, and the Inbox lists every request that waits. You can allow it once, always allow it with a rule you see before it is saved, deny it, deny it with a note the agent reads, or stop the task. A request waits as long as it takes, a restart of Honeypot included, and the work carries on when you answer. Set the levels and rules on an agent's page, under Permissions. [ADR 0007](docs/adr/0007-agent-permissions.md) says how it works.

An agent can also ask you a question when it needs a decision it cannot make itself, in a run, a factory task, or a chat. A question can offer options, mark the one the agent recommends, and take your own words. The Inbox lists every question that waits under **Needs your answer**, and the run, the chat, and the factory task show it at the end of the transcript. Pick an option or write an answer and select **Send answer**, and the agent carries on with it. **Cancel question** tells the agent that no answer is coming, so it carries on with its best judgment. A question waits as long as it takes, a restart of Honeypot included, and a factory task that waits on one holds its slot. The agent writes the question, and it may have read an issue, so Honeypot shows its words as plain text. [ADR 0012](docs/adr/0012-agent-questions.md) says how it works.

A board can have a factory, which starts work without a command. While its switch is on, the factory starts a run for each task on the board that you assigned to an agent, whose issue is open, and that sits in the ready column. It runs at most one task at a time, and all factories together at most two. Both limits are settings, and a run that waits for you counts. A finished task shows its branch and its pull request. A run that fails, or that a restart interrupts, leaves its task blocked until you press Retry, which puts it first in the queue. The Factory section shows each factory's queue and tasks, and runs you start by hand are under Runs. Move a queued task up or down with its arrows. Pick a task to read its run's transcript and answer what it asks right there. Stop cancels a task's run and takes the task out of the factory: it is unassigned until you assign it again. Pause all factories, on the Factory page, lets runs at work finish and starts nothing new until you turn it off. A factory's Overview counts its tasks and keeps a ledger of what happened, and the Inbox lists blocked and finished factory tasks beside the requests. While a factory is on, its board syncs from GitHub every 10 minutes by itself (`HONEYPOT_SYNC_EVERY_MS` changes the period). [ADR 0008](docs/adr/0008-factory-pickup.md) says how pickup works, and [ADR 0009](docs/adr/0009-factory-queue-pause-and-timed-sync.md) how the queue order, Pause all, Stop, and the timed sync work.

Each factory task goes through the steps of the factory's workflow. The one Honeypot ships is "Implement, then review": the agent you assigned implements the task, then a review agent reads the change and approves it or sends it back with a note. The review agent is the assigned agent unless you pick another in the factory's Settings, under Steps. Fix rounds, also in Settings, says how many times review may send the work back, two to start. One more and the task is blocked with the reason. Each agent finishes a step by reporting an outcome through Honeypot's own tool, so text in an issue cannot move a task. Every task shows its step track, and its transcript is split by step with each step's report. A step that a restart cut short leaves the task blocked, and Retry carries on at that step with the work done so far. The Workflows page shows the workflow and its rules. [ADR 0011](docs/adr/0011-workflow-steps.md) says how the steps work.

When review approves a factory task, the server pushes the run's branch to the GitHub repo of the task's issue and opens a pull request that closes the issue. You review and merge it on GitHub. Honeypot never merges. The agent never gets a GitHub credential: the server does the push after the run ends, with its own sign-in. [ADR 0010](docs/adr/0010-factory-pull-requests.md) says how it works.

The server pushes and opens pull requests with the same sign-in it reads issues with, `GITHUB_TOKEN` or else `gh auth token`. Set up one of the two:

- If you use the GitHub CLI, run `gh auth login` and choose HTTPS. Its token has the `repo` scope, which can push and open pull requests in every repo your account can write to.
- To give Honeypot less than that, create a fine-grained personal access token on GitHub under **Settings**, **Developer settings**, **Fine-grained tokens**. Limit it to the repos your factories work on. Give it read access to **Issues** and **Metadata**, and read and write access to **Contents** and **Pull requests**. Export it as `GITHUB_TOKEN` in the shell that runs `pnpm dev`. Do not put it in the root `.env`, which git tracks.

The server keeps the token in memory only. It never writes it to the database, a file, a remote URL, or a log. A finished task shows its pull request and its state on the factory page and in the Inbox, under **PRs to approve**. When a push or a pull request fails, the task says why. Fix the cause, then select **Retry the pull request**. A retry pushes the same commit again and never runs the agent again.

| Command | What it runs |
| --- | --- |
| `pnpm lint` | Biome lint and format check |
| `pnpm typecheck` | `tsc` for the root and every project |
| `pnpm test` | Vitest server tests, including the restart test. The run tests need `git`. Also every Storybook story of `libs/ui` and the prototype's Playwright tests, both in five themes. Those two need Chromium. The story tests run first, in their own Nx run ([ADR 0004](docs/adr/0004-ui-library.md) says why) |
| `pnpm db:check` | Fails if a schema change has no migration |
| `pnpm smoke` | The Playwright browser tests. Playwright runs Vite on port 5273, and each test starts its own server on port 4417 with a fresh database and a local GitHub stub |
| `pnpm storybook` | Storybook for `libs/ui` on `http://localhost:6006` |
| `pnpm prototype` | The prototype on `http://localhost:5190` |
| `pnpm probe:agent-access` | Runs a real agent as one run and one chat against harmless bait files, and fails when the agent reaches a file outside its folders. It needs a Claude login and is not part of CI |
| `pnpm design-system` | Rebuilds the generated files in `design-system/` from `libs/ui` and renders every preview. CI fails when the committed files differ from a fresh build |

[Nx](https://nx.dev) runs each project's `package.json` scripts as tasks. The projects are the two apps, `@primepaw/ui`, and `@primepaw/prototype`. Nx caches `typecheck`, `test`, `db:check`, `build`, and `build-storybook`, so a rerun with no file changes replays the stored result. Nx hides the output of a task that passes. Add `--output-style=static` to see it. To run one project's script, use `pnpm nx run <project>:<script>`, such as `pnpm nx run @honeypot/server:test`. [ADR 0002](docs/adr/0002-nx.md) says why.

After you change a table in a `schema.ts` file, run `pnpm nx run @honeypot/server:db:generate` and commit the new migration.

### Dev container (optional)

The repo also runs in a dev container, which provides Node 22, pnpm, and Chromium on Linux. You need Docker and the devcontainer CLI (`npm install --global @devcontainers/cli`). `scripts/devcontainer.sh up` starts the container on your active Docker context, and `scripts/devcontainer.sh <command>` runs a command in it, such as `scripts/devcontainer.sh pnpm dev`. The container receives `GITHUB_TOKEN` (or the host's `gh` login), `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, and your git name and email from the host shell. The container has no sandbox for agents, so a run or a chat with a real agent fails there. Use `HONEYPOT_RUNTIME=stub` in the container, or run real agents on the host. [ADR 0006](docs/adr/0006-agent-folder-limits.md) says why.

The container keeps its own `node_modules` and pnpm store in Docker volumes, so it and the host never share an install. It publishes the web app, the prototype, and Storybook on `localhost`. When another process already holds one of those ports, Docker gives the container the next free port in the range that `.devcontainer/devcontainer.json` lists, and `docker ps` shows which one. Run the host's dev servers or the container's, not both from one checkout, because both use the same database file.
