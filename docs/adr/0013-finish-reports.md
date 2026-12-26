# ADR 0013: A finish report is worked out from the stored run on every read, and quotes the agents only in its look back

- Status: accepted
- Date: 2026-12-26

## Context

Phase 5 of the factory plan asks for finish reports: when a factory task's pull request opens, or the task is blocked, the owner reads what happened without opening the transcript. The design is `ActionCenterReport` in the Primepaw mockups: what was done, time per session, the questions asked and who answered, and a retro.

The owner set these requirements:

- The facts come from stored data, never from an agent: total time and time per step visit, the agents that worked each step, fix rounds used, the questions asked with the owner's answers or the cancel, the permission requests and their answers, the branch and the pull request, and the outcome with its reason.
- A short look back comes from what the agents already wrote, the implementer's summary and the reviewers' verdicts, labelled as the agent's. No extra agent turn writes it.
- Token use or cost shows only if the runtime already reports it.
- The report shows on finished and blocked tasks in the factory's Tasks view and from the Inbox's Finished and Blocked entries.
- A task retried after it was blocked gets a new report for the new attempt, and the earlier reports stay readable.
- Work it out on read if that is simple and fast, and store it only if needed.

The folder limits, the sandbox, the permissions, the network deny, and pickup's one-commit claim of ADRs 0003, 0006, 0007, and 0008 stay as they are.

## Decision

| Concern | Choice |
| --- | --- |
| Stored or worked out | Worked out on every read. Every fact already lives in a table that keeps its rows: `runs` (start, end, outcome, branch, `resumed_from`), `run_steps` (each visit's step, agent, start, handoff time, reported outcome and note), `questions` and `permission_requests` by their run owner, and `pull_requests`. One report reads one run, its visits, and the run owner's rows through existing indexes, which is a handful of small queries. Nothing new is written, so there is no migration, no new event, and no way for a stored report to drift from the run. |
| Which runs | Every factory run that ended, from any factory, because a factory shows a task by its newest run from any factory. A run that is `running` or `waiting` has none. A retried run is a new run, so each attempt has its own report, and the blocked run's report reads the same afterwards because the run never changes once it ended. |
| Reading it | `GET /api/factories/:factoryId/tasks/:taskId/reports` lists the task's reports, newest first. `attempt` counts the task's factory runs in row order, never by clock times, as ADR 0009 does for the newest run. |
| Facts | The times are the run's and each visit's own. A step ends at its handoff, or at the run's end for the step it was at. The visit that a fix-rounds block records for the retry is left out, because nobody worked it. Fix rounds used is the most visits of one step, less one. The outcome is the run's state with the pull request, or its failure reason. The failure message is Honeypot's, and it is left out when the reason is the agent's own `failed` report, because that message quotes the agent's note. |
| Agent words | Only `lookBack` holds them: the newest note of the workflow's entry step as the summary, and the notes of every other step as verdicts, each with its agent, its step, and the outcome it reported. The facts carry the reported outcome, which the `report_outcome` tool's enum fixes, never the note. |
| Showing it | One dialog, opened by **Open report** on a blocked or finished task in the Tasks view, on a retried task in the queue, and on the Inbox's Blocked and Finished cards. A task with several attempts shows one tab per attempt. The dialog renders every agent's note and question as React text, never as HTML, under "Written by" its agent. |
| Cost | Left out. No runtime reports token use or cost to Honeypot, and the owner asked for no new tracking. |

## Consequences

- Every factory run that ended before this change has a report too, because nothing needed to be recorded for it. A run from before workflows shows its total time and outcome, and says it has no step times.
- A report costs a few queries per run on each read. The dialog reads it only when the owner opens it, so the factory and Inbox lists cost nothing more.
- The look back is only as good as the agents' notes. A step agent that ended without reporting leaves no note, and the report says so.
- Questions and requests show the agent's name, not their step. Their rows have no visit, and matching them to a visit by time would trust the clock.
- If a later report needs a fact that no table keeps, such as cost, that fact gets its own column on the run or visit, and the report reads it the same way.

## Alternatives considered

- **Store a report row when the run ends.** It would freeze the report, but every fact in it is already frozen in rows that never change after the run ends. It would need a migration, a new event, a write in the run's end commit, and nothing for runs that ended earlier.
- **Have an agent write a retro in an extra turn.** The owner ruled it out. It costs a session per task, and its words would sit beside the facts.
- **Read the summary from the transcript's last text block.** The implement step's `report_outcome` note is the summary the seed workflow's instructions ask for, and it is already in `run_steps`, so the report needs no transcript.
