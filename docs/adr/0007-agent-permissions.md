# ADR 0007: An agent asks before it acts, and a waiting request survives a restart

- Status: accepted
- Date: 2026-12-20

## Context

[ADR 0003](0003-agent-runtime.md) decided what an agent may do with a fixed list of tool rules. An agent could edit files and commit, and every other command was denied with no way to allow it. The owner could not let an agent run a test, and could not stop one from editing.

[ADR 0006](0006-agent-folder-limits.md) holds an agent to its folders and closes the network. Those limits stay. This decision is about what an agent may do inside them, and who decides.

The owner set three requirements. Reading files and the board is allowed, editing files and running commands ask first, and git commits stay allowed. A request that waits when Honeypot stops still waits after the restart, and answering it then carries the work on. An action never runs before it is allowed, and never twice because of a restart.

## Decision

Every tool call of every run and chat turn passes one check before it runs. The check answers allow, deny, or ask.

| Concern | Choice |
| --- | --- |
| Where the check runs | A `PreToolUse` hook with no matcher in `modules/runs/claude.ts`, so it sees every tool call, a file tool and a subagent's call included. The adapter passes each call to the `PermissionGate` that the runs or chats store built, and decides nothing itself. A check that throws blocks the call (`onFailure: "block"`). `permissionMode` is `dontAsk`, so Claude Code denies whatever the hook does not allow. No `allowedTools` list and no `acceptEdits` approve a call any more. |
| Whose permissions | A `PermissionSubject` is the companion or one agent. Levels and rules belong to one subject and never to another. |
| Kinds of action | `read`, `edit`, `command`, `commit`, `network`, `other`, and `mcp:<server>` for each MCP server. `git status`, `diff`, and `log` count as `read`, and `git add` and `commit` as `commit`. `cd` counts as `read`, because the parts after it are each checked. A tool Honeypot does not know is `other`. Claude Code's own bookkeeping tools, such as its task list, are not checked. |
| Levels | Allow, Ask, or Deny for each kind, and optionally for one MCP tool. Every subject starts at: `read`, `commit`, and the board tools Allow, `network` Deny, everything else Ask. Only a level that differs from its start is stored, so the migration adds no row for an existing agent. `network` is fixed at Deny. Opening it needs a change to ADR 0006. |
| Rules | A saved rule allows or denies one kind of action whose target matches a pattern, for one subject, everywhere or in one project, chat, or run. The target is a command's text, a file's path inside the agent's folder, or a tool's name. `*` matches anything. Honeypot matches rules itself, because the agent loads no settings (`settingSources: []`). |
| Order | Fixed limits, then a deny rule, then a kind or tool set to Deny, then an allow rule, then the level. The first that matches decides, so a deny always wins. The fixed limits are the folder check of ADR 0006 and the refusal of `git push`, `checkout`, and `switch`. |
| Compound commands | A command is split where the shell starts another command. It runs without asking only when every part is allowed, and it is denied when any part is. A rule with no `*` covers a whole command as written. A command that substitutes, redirects, or groups gets no other allow rule, because its text does not say what runs. |
| Asking | The hook answers `defer`. Claude Code ends the turn and its process exits. Honeypot stores a `PermissionRequest` and the run or chat reads `waiting`. Nothing holds a timer, and waiting never becomes Allow. |
| Answering | Allow once, Always allow with a rule, Deny, Deny with a note, or Stop task. The first answer wins, decided in one database write, and a later answer is a `conflict`. Honeypot then resumes the session with no new prompt. Claude Code makes the same call again with the same id, the hook finds the answer, and the call runs or returns the denial and the note as its result. |
| A one-time approval | It belongs to one stored call. It is spent when the call starts, and it is void when the turn ends without the call. |
| Rules and waiting requests | A new rule answers the same subject's waiting requests that it covers. A level moved to Deny denies the ones it covers. A level moved to Allow leaves them waiting. The history marks all of these. |
| Stopping | Stopping a chat, deleting it, or cancelling a run withdraws its request. Deleting an agent cancels its waiting runs, which withdraws their requests. |
| Subagents | A subagent's call that would ask is denied with a message to hand the call back to the main agent. A deferred call inside a subagent ends the subagent silently, so it cannot ask. |
| Risky actions | An action whose text says it is hard to undo, such as `rm`, a forced git command, or a tool named `delete`, offers no Always allow and no keyboard shortcut. The guess only takes shortcuts away and never allows anything. |
| History | Every checked action is one `PermissionDecision`: what it was, the outcome, and who or what decided. |
| The Inbox | It lists every waiting request. An Allow there is sent after five seconds and can be undone until then. A Deny is sent at once. |

### Restart

A run that waits keeps its `running` row and gains `waiting_since`. A chat's status is `waiting`. Both keep the Claude session id. On start, `recover()` reads each unfinished run and chat with its newest request:

| Honeypot stopped | After the restart |
| --- | --- |
| while the request waited | It still waits. The answer resumes the session, and the call runs once. |
| after the answer, before the agent got it | Honeypot resumes the session and tells the agent what happened. The stored answer applies once, and only to a call with the same tool and the same input. Any other call is checked again. |
| while the allowed action ran | The run or chat fails, and says that nobody knows whether the action finished. Honeypot does not run it again. |
| at any other time | The run fails as `interrupted` and the chat fails, as before. |

These were checked against real sessions on Claude Code 2.1.322 before the build: a deferred call survives its process, a resume runs it once under the same id, a kill before the action leaves it not run, and a kill during it does not rerun it.

## Consequences

- Existing agents and the companion now ask before every edit and every command that is not a git read or a commit. The owner sets a level to Allow or saves rules to stop the questions.
- A run can now run tests once its owner allows the command. A package install still fails, because commands have no network.
- An approval never widens the folders or the sandbox. An MCP server's tool is the exception that ADR 0006 already names: it runs outside both, and its card says so.
- Several calls made in one step that all ask are answered one at a time. Claude Code keeps one deferred call and the agent makes the others again, so the order is not fixed. The agent is told to make such calls one by one.
- Two tables that grow without bound are new: requests and decisions. Nothing prunes them yet.
- The stub runtime passes the same gate, so the tests cover the check, the waiting state, and every restart point without a real agent.

## Alternatives considered

- **Hold the hook open until the answer.** The call would be lost when Honeypot stops, which the owner ruled out, and each waiting agent would keep a process.
- **`canUseTool`.** It does not see a call that `acceptEdits` or an allow rule already approved, and it has the same lost-call problem.
- **Cancel waiting requests on restart.** The owner ruled it out.
- **Rerun an action whose end is unknown.** A command can do harm twice. Saying so and stopping leaves the choice to the owner.
- **Claude Code's own permission rules.** They live in settings files that the agent does not load, they cannot be scoped to one agent, and their answers are not in Honeypot's database.
- **A new `waiting` value in the runs table's state column.** SQLite rebuilds a table to change its check, and the rebuild inside a migration would delete every stored transcript part of every run.
