# ADR 0012: An agent can ask the owner a question, and waits for the answer the way it waits for a permission

- Status: accepted. The [addendum](#addendum-honeypots-tools-come-from-a-server-claude-code-connects-at-boot) replaces the Delivery row, the restart rows, and the consequence on how the answer arrives.
- Date: 2026-12-26
- Issues: [#35 Decide whether a run can stop and wait for a person](https://github.com/randalvance/honeypot/issues/35)

## Context

[ADR 0007](0007-agent-permissions.md) let a run or a chat turn stop on a tool call, wait for the owner as long as it takes, a restart included, and carry on with the answer. That settled #35 for tool approvals. Questions were still open, and phase 5 of the factory plan asks for them first: an agent asks the owner something, with options, and waits.

The owner set these requirements:

- A question has its text, optional options with an optional recommended one, and whether a written answer is allowed.
- The run or chat turn waits on the same defer and resume path as a permission request. No timeout: it waits until the owner answers or cancels.
- The owner answers from the Inbox and from the question card on the task in the factory's Tasks view. The answer goes back to the agent as its tool result. Claude Code cannot do that today, so the answer comes as the prompt that resumes the session (see Delivery).
- A factory task whose agent asked is waiting on you, and holds its slot like any live run.
- A question still waiting after a restart is still there and answerable.
- The owner can cancel a question, and the agent gets a clear result.
- The question's words come from the agent, which may have read issue text, so they show as text. Only the owner answers, through the API.

The folder limits, the sandbox, the permission levels, and the network deny of ADRs 0003, 0006, and 0007 stay as they are.

## Decision

| Concern | Choice |
| --- | --- |
| The tool | `ask_owner`, one of Honeypot's own tools, so the agent calls `mcp__honeypot__ask_owner`. Its input is `question`, an optional `context`, up to six `options` with a `label`, an optional `description`, and at most one `recommended`, and `allow_text`. A question with no options always takes a written answer. Every run and chat turn offers it, with or without a board. |
| Where it waits | The same `PreToolUse` hook as every call. `permissions.gate` sends an `ask_owner` call to the questions store, and every other call to the permission check. A new question answers `ask`, which ADR 0007 turns into `defer`: Claude Code ends the turn, the session ends `waiting`, and `permissions.ask` stores a `Question` instead of a `PermissionRequest`. Nothing holds a process or a timer. |
| Levels and rules | They do not apply. A question is not an action, so it always asks, and no rule or level answers it. A subagent's question is denied with a message that the main agent can ask. A call whose input the tool would refuse is let through, so the agent reads the reason, and nobody is asked. |
| Storage | `modules/questions` owns the `questions` table: the call, the agent's input as sent, the question's fields, and its state. No foreign key to chats or runs, as for requests, so a question stays after its chat is deleted. |
| Answering | `POST /api/questions/:id/answer` with an option, text, or both, and `POST /api/questions/:id/cancel`. The first one wins in one database write, and any later one is a `conflict`. An option must be one of the question's, and text needs a question that takes it, or the answer is `invalid_request`. |
| Delivery | Honeypot resumes the session with a prompt and sets `CLAUDE_CODE_DROP_UNAVAILABLE_DEFERRED_TOOL=1` for that resume only. Claude Code drops the deferred `ask_owner` call, ends that turn with `tool_deferred_unavailable`, and reads the prompt as the next turn. The prompt is a fixed template: `[Honeypot] The reply to your ask_owner question <id>. It takes the place of that call's result, so do not make the call again.`, a blank line, then `The owner answered your question.` with `They chose: <option>` and `They wrote: <text>`, or the cancel words. It carries nothing else: not the question, its context, or anything an issue or the agent wrote, except the option label the owner picked. The answer comes only from the stored row, which only the API writes. The question is marked delivered when that turn ends or stops on another call, so a permission request it then waits on resumes as a permission request. Permission resumes and new sessions never set the variable, and Honeypot removes it from the environment it passes on, so a permission resume still makes its call again. |
| Cancel | The agent reads, in the same template: "The owner cancelled this question without answering, and no answer is coming. Do not ask it again. Carry on with your best judgment and say in your final message what you assumed, or stop and say why if you cannot go on without an answer." The agent goes on with its turn. |
| Stopping | Cancelling a run, stopping or deleting a chat, or deleting the agent withdraws its question, as for a request. |
| Waiting state | A run that waits on a question is `waiting`, like one that waits on a request. A factory already shows a `waiting` run's task as waiting on you and counts it towards both limits, so a question holds its slot with no change to pickup. |
| Showing it | The Inbox lists waiting questions under "Needs your answer", beside requests. A run's transcript, which the factory's task pane and the run page both show, and a chat end with the question card when one waits. The card renders the question, its context, and its options as React text, never as HTML. It offers Send answer, Cancel question, and Stop task. |

### Restart

A run or chat that waits on a question keeps waiting as ADR 0007 says, and `unsettled` reads the newest question beside the newest request.

| Honeypot stopped | After the restart |
| --- | --- |
| while the question waited | It still waits. The answer resumes the session the same way as without a restart. |
| after the answer or cancel, before the agent got it | Honeypot resumes the session with the same prompt and the same variable. If the agent asks the same question again in that turn anyway, the stored answer is the call's result. The answer is marked delivered when that turn ends or stops on another call. |
| at any other time | As before: the run fails as `interrupted` and the chat fails. |

## Consequences

- Agents in runs, factory runs, and chats can ask, and every factory task can now wait on the owner for a question as well as for a permission. A factory at a run limit of 1 stops behind an unanswered question, as it does behind a request.
- An agent asks one question per call. The design shows several questions in one card. Asking them one after another is enough for now, and the tool can take a list later without a new table.
- A question has one choice at most. Multiple choice can come with the list.
- `docs/domain.md` gains Question. `ServerEvent` gains `question.changed`.
- **The answer is a prompt, not the tool's result.** Claude Code 2.1.322 checks a deferred call's tool before Honeypot's in-process tool server connects, so on a plain resume it says `mcp__honeypot__ask_owner` is not available and ends the session. `alwaysLoad` and `MCP_CONNECTION_NONBLOCKING=false` do not change that. Permission requests are not affected, because they defer Claude Code's own tools. Switch back to a plain resume, with the answer as the call's result, once a deferred call to an SDK MCP tool can run on resume. The test for that is the live check below with the variable left out.
- The transcript shows the dropped call's result as Claude Code's error, "mcp__honeypot__ask_owner isn't available, so this deferred call was dropped without running.", right before the agent goes on with the answer.
- A live check on Claude Code 2.1.322 with a real agent on a sample repo: a run asked, was answered, and carried out the answer. A run asked, the server restarted, the answer came after, and the run carried it out. A cancelled question made the agent go on with its own recommendation and say so. A chat asked and repeated the answer. The stub runtime models Claude Code here: it drops the call when the resume says to, and fails a plain resume of a Honeypot tool's call. So the tests fail if a question resume leaves the variable out or a permission resume sets it.
- The question table grows without bound, like requests. Nothing prunes it yet.

## Alternatives considered

- **A question as a kind of permission request.** It would share one table, but a request's state, its rule choices, and its decision history are about actions, and every reader would branch on the kind. A separate table keeps each model plain, and the gate routes one tool name.
- **Run the Honeypot tools as a separate stdio MCP server**, so Claude Code might see them at boot. It would move the tools out of the process that owns the database, and nothing showed that Claude Code waits for a stdio server before that check either.
- **Return the answer as a denial.** The hook can deny with the answer as the reason, which needs no tool code. The agent would read an error, and the transcript would show a refused call, so the answer comes back as the tool's own result instead.
- **Claude Code's own `AskUserQuestion`.** It asks whoever runs Claude Code. Honeypot runs it headless, so nobody would see it, and its answer would not survive a restart.
- **A timeout.** The owner ruled it out.

## Addendum: Honeypot's tools come from a server Claude Code connects at boot

- Date: 2026-12-26

### Cause

A live check found factory tasks blocked with `agent_failed` after a resume. After the owner allowed a call, the review agent said that `report_outcome` no longer existed, and ended without a report.

Claude Code 2.1.322 connects an in-process SDK MCP server only when it starts on its queue of prompts. A resume that answers a permission makes the deferred call again before that. The turn that call ends goes to the model with a `deferred_tools_delta` that retracts every `mcp__honeypot__*` tool with the cause `not_configured`, and a note that the `honeypot` server disconnected. The agent believes the note. A script with a real agent reproduced the loss on every permission resume it tried.

Most question resumes escaped. The drop variable ended the first turn on the dropped call, and the answer prompt ran as a queued turn, after the server connected. An agent that kept working after a resume could also get the tools back, because a later turn re-announces them once the server connects. So the loss showed where the agent's next call after the resume was `report_outcome`, as at the end of a review.

### Decision

| Concern | Choice |
| --- | --- |
| Where the tools run | `runs/tool-server.ts` serves a session's tools as an MCP server over HTTP on `127.0.0.1`, on a free port, with a random bearer token. It runs in the Honeypot server process, so the tools still reach the database directly. The Claude adapter starts it for each run session and chat turn that has tools and closes it when the session ends. Claude Code gets it as an `http` server named `honeypot` with `alwaysLoad`, which it connects before the first turn, a resumed call included. |
| Who can reach it | Only Claude Code. The sandbox closes the network to the agent's commands, loopback included, and the token keeps out other processes on the machine. |
| Delivery | A question resume is a plain resume, like a permission resume. Claude Code makes the deferred `ask_owner` call again. The permission check finds the answered question by the call's id and allows the call, and the tool returns the owner's answer or the cancel words as the call's result. The tool marks the question delivered when it returns. There is no answer prompt, and Honeypot never sets `CLAUDE_CODE_DROP_UNAVAILABLE_DEFERRED_TOOL`. It still removes that variable from the environment it passes on, so a resume always makes its call again. |
| Restart | A question answered before a stop and not yet delivered resumes the same way after the restart. Its call is still deferred in the session, because the tool marks delivery only when it returns the answer. A stop after the tool returned the answer cuts the agent off mid-turn, so the run fails as `interrupted`, like any stop while a run works. Marking delivery later, at the end of the turn, would make that resume hang: the session would have no deferred call left to make again, and no prompt. |

The answer is still built only from the stored row, which only the API writes, so issue text and agent prose cannot fake an answer. `report_outcome` is still the only way to report an outcome. The folder limits, the sandbox, the permission levels, and the network deny are unchanged.

### Consequences

- Every kind of resume keeps Honeypot's tools: a permission answer, a question answer, a question cancel, and each of these after a restart.
- The transcript shows the answer as the `ask_owner` call's result. The "isn't available, so this deferred call was dropped" error and the answer prompt are gone.
- Each session with tools opens one loopback port while it runs.
- `pnpm probe:agent-access` now runs a third session that stops on two commands and a question, resumes after each with no prompt, and checks that each call ran and `report_outcome` worked. On the in-process server it fails its `report-after-resume` check.
- The stub runtime models Claude Code as Honeypot now runs it: a resume with no prompt makes the waiting call again, a Honeypot tool's call included. The stub cannot model how the tools are served, so the probe is the check for that.

### Alternatives considered

- **A stdio MCP server.** Claude Code also connects it at boot, and a test with one kept the tools on every permission resume. It would run in a child process, and its tools would need a way back to the server's database. The HTTP server runs inside the server.
- **Retry the step's last turn when a resumed visit ends without a report.** It would add a turn the agent did not ask for and change what the owner sees, and it hides the cause.
- **Keep the answer prompt and the drop variable.** With the tools connected at boot, Claude Code no longer drops the `ask_owner` call, so the agent would get the answer twice.

