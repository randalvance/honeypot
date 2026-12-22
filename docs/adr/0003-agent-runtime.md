# ADR 0003: Agents run through a runtime adapter, each in its own worktree

- Status: accepted. [ADR 0007](0007-agent-permissions.md) replaces its tool rules and changes what a restart does to a run or chat that waits for its owner.
- Date: 2026-11-18
- Epic: [#4 Agent runtime: run one agent on one task](https://github.com/randalvance/honeypot/issues/4)

## Context

Epic #4 runs an agent on a brief in a project repo. Its first acceptance box asks that an API call run an agent on a sample repo with the brief "add a line to the README", and that the commit appear on the run's own branch. Its fourth box asks that two concurrent runs on one repo each change only their own worktree.

The first agent is Claude, through the Claude Agent SDK. A test cannot call it. It needs an API key, it costs money per run, and it answers differently each time. The browser tests start the server as a child process, so they can configure it only through environment variables.

Nothing in the codebase cloned a repo or ran git before this epic.

## Decision

The runs module calls one interface, `RuntimeAdapter`, and owns everything around the agent: the worktree, the final commit, and the run's state.

| Concern | Choice |
| --- | --- |
| Agent SDK | `@anthropic-ai/claude-agent-sdk` 0.3.322, pinned exactly. It was the newest release that `minimumReleaseAge` allowed when the epic started. `modules/runs/claude.ts` is the only file that imports it, and it loads the SDK with a dynamic import, so the tests never load it. |
| Adapter | `RuntimeAdapter.run(session, signal)` resolves `finished` or `failed` and never rejects. `RuntimeAdapter.chat(turn, signal)` runs one turn of a multi-turn chat and returns the Claude session id alongside its outcome. Both accept an `onPart` callback for structured `TranscriptPart` items. The stores build the inputs, so an adapter never reads the database. |
| Picking an adapter | `RuntimeConfig` is data, either `{ kind: "claude", executablePath? }` or `{ kind: "stub", gateDir? }`. `main.ts` builds it from `HONEYPOT_RUNTIME`, optional `HONEYPOT_CLAUDE_PATH`, and `HONEYPOT_STUB_GATE_DIR`, so the browser tests pick the stub the same way they pick the GitHub stub. When `HONEYPOT_CLAUDE_PATH` is set, the Claude adapter passes it as `pathToClaudeCodeExecutable`. |
| The stub | For runs, it emits an `Edit` tool call and result, appends the brief to `README.md`, and emits a summary text part without running git. For chats, it emits reasoning, a `Read` tool call and result, and an echo or resumed reply. Each further line of a brief or prompt is one more tool call, and every call passes the permission check of ADR 0007 first. The call names the turn's folders, and the result names the repo that git finds from the working directory, so a test can see both. A brief or prompt that starts with `fail:` ends as failed. With a gate folder, each run writes `<gateDir>/<runId>.held` and each chat turn writes `<gateDir>/chat-<chatId>.held` and waits until a test deletes that file. |
| Streamed transcripts | `claude.ts` extracts `text`, `reasoning`, `tool_call`, and `tool_result` parts from SDK messages and delivers them to `onPart`. The runs store persists each part in `run_parts` and emits `run.part` over SSE. The chats store appends each part to the streaming assistant message and emits `chat.part` over SSE. |
| Multi-turn chats | Each chat uses `<workspace>/chats/chat-<id>/cwd` and `<workspace>/chats/chat-<id>/scratch`. The `cwd` folder is empty and is never a repo: `GIT_CEILING_DIRECTORIES` names the chat's folder, so git there finds no repo in a parent folder, such as the Honeypot checkout that holds the workspace. A chat on a local repo keeps that `cwd`, because Claude Code stores a session under its working directory and a new one would orphan the chat. It gets the repo's folder as an `additionalDirectories` entry and a deny rule for edits under the folder. `git -C <folder>` with `status`, `diff`, or `log` counts as reading in the permission check of ADR 0007. The sandbox of [ADR 0006](0006-agent-folder-limits.md) is what keeps a command from writing there. `GIT_OPTIONAL_LOCKS=0` keeps `git status` from rewriting the folder's index. A path with a character outside letters, digits, spaces, and `/.@+=,:~%-_` gets none of this, because a rule would read it as a pattern, and the chat reads it with the file tools only. The chat's system prompt names the `git -C` form. A chat on a GitHub repo gets no checkout. The Claude adapter captures `session_id` from SDK messages, stores it on the chat row as `claudeSessionId`, and passes it as `resume` on follow-up turns. Stopping a chat aborts the turn and marks its streaming message `stopped`. Cancelling a run aborts the session and ends the run `failed` with reason `cancelled`. |
| Repo layout | One bare clone per repo at `<workspace>/repos/<owner>/<name>.git`, with no checkout, shared by every run. Each run adds its own worktree at `<workspace>/worktrees/run-<id>` on its own branch, `honeypot/run-<id>`, cut from the remote's default branch. `<workspace>/scratch/run-<id>` holds the agent's config folder outside the worktree. Opening a worktree runs one at a time per repo. In a stress run of 16 opens at once on one clone without that, 6 of 480 `git worktree add` calls failed while reading a sibling worktree's half-written admin folder. |
| Clone source | `GITHUB_SERVER_URL`, default `https://github.com`, which is the name GitHub Actions already sets. The tests point it at a folder of local bare repos. |
| The final commit | When the adapter finishes, the runtime stages whatever the agent left uncommitted and commits it as one commit on the run's branch. The run records the branch tip as its `head`. A failed session commits nothing, and its worktree keeps the changes. |
| Hermetic git | Every git process the runtime starts, and the agent's own environment, carry the agent's name and the email `<agentId>@agents.honeypot.invalid` in `GIT_AUTHOR_*` and `GIT_COMMITTER_*`, plus `commit.gpgsign=false`. The identity goes in the environment because the dev container exports the developer's identity there, and git prefers the environment over repo config. Git reads no system config and never prompts. Honeypot's own git still reads the global config, so the dev container's `gh` credential helper can fetch private repos. The agent's git reads no global config. |
| Hermetic agent | `settingSources: []` loads no user or project settings and no `CLAUDE.md`. `strictMcpConfig: true` loads only the agent's MCP servers. `CLAUDE_CONFIG_DIR` points into the run's scratch folder when `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` is set. With neither, the agent keeps the developer's own config folder, because Claude Code stores its login under the config folder's name and a scratch folder has none. The agent then signs in as the developer and writes its session files to that folder, and it still loads no settings from it. The agent's environment drops `GITHUB_TOKEN` and `GH_TOKEN`, and its commands get only the variables that [ADR 0006](0006-agent-folder-limits.md) lists. Every tool call passes Honeypot's permission check ([ADR 0007](0007-agent-permissions.md)), and `permissionMode: "dontAsk"` denies whatever the check does not allow. Claude Code itself refuses `git push`, `checkout`, `switch`, `WebFetch`, and `WebSearch`. ADR 0006 adds the sandbox and the file tool check that hold an agent to its folders. The runtime copies the agent's skills into a per-run plugin, and the `skills` option enables only those. |
| Restarts | Shutdown aborts every live run and writes nothing for it. The next start's `runs.recover()` fails each row that is still `running` with the reason `interrupted`, unless the run waits for its owner or holds an answer its agent never got, which ADR 0007 covers. `recover()` is the only writer of that reason, so a crash and a clean stop end the same way. |

## Consequences

- The tests and the browser tests never start a Claude Code process. `claude.ts` runs only under `pnpm dev`, which needs `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, or a Claude Code login on the machine. The server reads the variables from the shell that starts it, and the optional dev container passes both in from the host. Set `HONEYPOT_CLAUDE_PATH` to point the SDK at a custom Claude Code binary.
- `pnpm test` needs `git` on the `PATH`.
- Worktrees, run branches, and bare clones stay on disk after a run ends. Cleanup is a later decision.
- Runs never push. A later epic pushes the run's branch and opens a pull request.
- Each Claude run is one Claude Code process. Nothing caps how many run at once yet.
- Outcome lists (box 3) extend `Session` and `RunFailure` without changing what exists. Streamed transcripts (`run.part` and `chat.part`), multi-turn chats, and cancel (`cancelled`) already use that extension path. A stored failure reason is never renamed or removed, because run rows keep parsing forever.

## Alternatives considered

- **A full clone per run.** Each run would fetch the whole history, and five runs on one repo would hold five object stores.
- **One shared checkout with a branch switch per run.** Two concurrent runs would edit the same files, which box 4 rules out.
- **Pass the adapter object into `start()`.** The server tests could do that, but the browser tests start `main.ts` as a process and can set only environment variables.
- **Let the agent make every commit.** An agent that edits files and stops without committing would leave its run with no commit, so box 1 would depend on the model remembering a step.
- **`permissionMode: "bypassPermissions"`.** The agent could then run any shell command, `git push` included.
- **Mock the SDK's `query` in the tests.** The test would check our call against our own guess of the SDK's behavior, and it would still need an update on each SDK release.
