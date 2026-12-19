# ADR 0006: An agent reaches only its own folders, and the operating system enforces it

- Status: accepted. [ADR 0007](0007-agent-permissions.md) replaces the tool rules named here with a permission check. The folders, the sandbox, and the closed network stay as written.
- Date: 2026-12-19

## Context

Honeypot runs on its owner's laptop, under the owner's account. An agent in a chat or a run reads GitHub issue text that other people wrote, so the text an agent reads can try to steer it. Honeypot has to assume that an agent may act against its owner.

[ADR 0003](0003-agent-runtime.md) limited an agent with tool rules. The rules allowed the file tools with no folder, and they allowed a few git commands by matching the command's text. A probe with a real agent and harmless bait files showed what that left open:

- The file tools read and searched any file the owner's account can read, and wrote files outside the worktree.
- An allowed git command wrote a file at a path the agent chose, in a chat's read-only project folder too.
- An allowed git command ran a program that the repo's config names, with the owner's full access.
- Every environment variable of the server except `GITHUB_TOKEN` and `GH_TOKEN` reached the agent's commands.
- Honeypot's own final commit trusted the worktree's `.git` link, which the agent can write, so a planted git folder could make that commit run a program outside any limit.

A rule that matches command text cannot close these. Git has too many options that write a file or run a program.

## Decision

Each run and each chat turn carries a `FolderAccess`, and two layers enforce it.

| Concern | Choice |
| --- | --- |
| The shape | `FolderAccess` in `modules/runs/access.ts` lists the folders an agent reads and writes, the folders it only reads, and git's own storage, which only its commands reach. The store that starts the agent builds it, so an adapter decides nothing about which folders. |
| A chat | It writes its own working folder, `<workspace>/chats/chat-<id>/cwd`. It reads that folder and, on a local repo, the project's folder. The project folder stays read-only. |
| A run | It reads and writes its worktree. Its commands also write the four places in Honeypot's clone that `git add` and `git commit` need on the run's branch: the worktree's admin folder, `objects`, and the `honeypot` folders under `refs/heads` and `logs/refs/heads`. Its commands read the rest of that clone. The clone's `config` and `hooks` stay closed, because git runs programs they name. |
| Commands | The Claude Agent SDK's sandbox runs every Bash command and its child processes: Seatbelt on macOS, bubblewrap on Linux. Reading is denied in the home folder and in Honeypot's data folder, workspace, skills library, and checkout, and allowed again in the agent's folders. Writing is allowed only in the folders the agent writes. The permission check of ADR 0007 is a second layer, so a sandboxed command still needs it to allow the call (`autoAllowBashIfSandboxed: false`), and no command leaves the sandbox (`allowUnsandboxedCommands: false`). |
| File tools | Claude Code runs Read, Edit, Write, Glob, and Grep itself, so the sandbox does not cover them. The `PreToolUse` hook checks each call with `checkFileTool` before any permission of ADR 0007 is read, so no level, rule, or approval reaches a path outside the folders. It resolves `..` and symlinks, denies a path outside the folders with a reason that names the folders, and allows a read in a read-only folder. A hook that fails blocks the call. |
| No sandbox | `failIfUnavailable: true` makes Claude Code end the session with an error when the sandbox cannot start. The run or the chat fails with that message, which names the missing programs. Honeypot never runs an agent's command without the sandbox. |
| Environment | Claude Code keeps the server's environment, because it signs in with it. The sandbox removes every inherited variable from the agent's commands except `PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `LANG`, `LC_*`, `TERM`, `TZ`, and `TMPDIR`, and the git variables Honeypot sets. |
| The agent's git | It reads no config, ignore file, or attributes file from the home folder (`GIT_CONFIG_GLOBAL` and `GIT_CONFIG_NOSYSTEM`), because it cannot open them and git stops on a config file it cannot open. |
| Honeypot's commit | `commitAll` names the repo with `GIT_DIR`, `GIT_COMMON_DIR`, and `GIT_WORK_TREE`. It uses Honeypot's clone and that clone's config whatever the worktree's `.git` says. |
| Claude Code's own folders | The agent reads two folders that Claude Code fills for it: its skills in the scratch folder, and the tool results too long for the conversation, which Claude Code saves under its config folder in a folder named after the working folder. |
| Telling the agent | The system prompt lists the folders and says that a refused call is Honeypot's limit. A refusal appears in the transcript as the tool's result, so the owner sees it too. |
| The probe | `pnpm probe:agent-access` runs a real agent as one run and one chat against bait files and checks the disk and the transcript. Run it after an SDK upgrade or a change to `claude.ts`. It needs a Claude login. |

The sandbox blocks all network access for commands, loopback included. That is a side effect of turning it on, and the allowed git commands need none.

## Consequences

- A chat or a run fails at its start on a machine with no sandbox. macOS has one. Linux needs `bubblewrap` and `socat`. The tests and CI use the stub and need neither.
- The dev container has no sandbox. It lacks the two packages, so a session with a real agent fails at its start. Installing them is not enough: in a `node:22-bookworm` container, `bwrap` could not create its namespaces under Docker's default profile. Real agents in the dev container need the owner to choose between a looser container and Claude Code's weaker nested sandbox (`enableWeakerNestedSandbox`).
- The agent's git ignores the developer's global ignore file. Honeypot's final commit still reads the developer's git config.
- A local repo whose path has a character that a sandbox path list reads as a wildcard is left out of the sandbox lists. A chat reads it with the file tools, and commands cannot reach it.
- A run runs a test once its owner allows the command ([ADR 0007](0007-agent-permissions.md)). It still cannot install packages. That needs the registry's domain in the sandbox's network list and the package manager's cache folder in the run's access.

### What stays open

- An agent's own MCP servers run outside the sandbox with the owner's access, and an http server reaches whatever its URL names. The profile's author decides what they are.
- Claude Code itself runs outside the sandbox, with the server's environment. Only its tools are limited.
- Commands read what the account can read outside the home folder and Honeypot's folders: system folders, other disks, `/tmp`, and the per-user temp folder. The file tools cannot.
- Every session's commands share one temp folder, `/tmp/claude-<uid>`.
- A run's commands write the `objects` folder and the `honeypot` branch folder of its repo's clone, so one run can change another run's branch of the same repo.
- A chat reads everything in its project folder, secrets in that folder included.

## Alternatives considered

- **More deny rules for git options.** Each rule matches one spelling of one option. The probe found three ways through, and git has more.
- **A deny list for the file tools.** A deny rule wins over an allow rule, so "deny everything, allow these folders" cannot be written as rules. The hook compares resolved paths.
- **A container or a separate account for each agent.** It limits Claude Code too, and it is the stronger design. It needs Docker on the laptop or an account per agent, and the Claude Code login on the laptop may not reach it.
- **Let the sandbox approve every command (`autoAllowBashIfSandboxed`).** A run could then run tests. It also widens what a misled agent can do inside its folders, and package installs need network access. The owner asked to leave network access as it is.
- **Hide the shared temp folders.** With `/tmp` unreadable, sandboxed commands could not write their own temp files, because Claude Code puts them in `/tmp/claude-<uid>`.
