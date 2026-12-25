# ADR 0011: A factory run follows a workflow, one step visit at a time, and only Honeypot's tool reports an outcome

- Status: accepted
- Date: 2026-12-25
- Issues: [#5 Workflows: steps and handoffs](https://github.com/randalvance/honeypot/issues/5), [#33 Decide whether work flows by agent routing or by playbooks and workflows](https://github.com/randalvance/honeypot/issues/33)

## Context

Until now a factory ran one agent per task ([ADR 0008](0008-factory-pickup.md)), and a finished run opened its pull request ([ADR 0010](0010-factory-pull-requests.md)) with nobody but the owner looking at the change. Epic #5 asks for workflows, so a task goes through implement and then review.

The owner decided it this way:

- #33, option 3. The prototype's steps become the seed workflow, stored as a workflow. Playbooks, which pick a workflow for a task, come later.
- The seed workflow is implement, then review. Review sends the work back to implement on `changes_requested` and ends the run on `approved`. On approval the pull request opens as before. Honeypot never merges.
- D11. The task's assigned agent does implement. The factory's settings choose the agent for the other steps.
- Fix rounds is a factory setting, two to start. Past it, the task is blocked with the reason.
- Nothing restarts by itself. A step that a restart interrupted leaves the task blocked, and Retry carries on from the last handoff with no duplicate handoffs.
- Each step's run counts towards the limits, and a waiting run holds its slot.
- Human gates, playbooks, and a full workflow editor are out. A read-only view and the steps table in Settings are enough.

The limits from ADRs 0003, 0006, and 0007 hold for every step: the folders, the sandbox, the permission check, and the network deny. A review agent never pushes.

## Decision

| Concern | Choice |
| --- | --- |
| Workflow | `modules/workflows` owns the `workflows` table: an id and the definition as JSON. The zod schema in `workflows/model.ts` enforces every rule in the domain model and names the rule a workflow breaks. The server inserts the seed at start with `ON CONFLICT DO NOTHING`, so a restart never changes it. Every factory follows the seed. `GET /api/workflows` and `GET /api/workflows/:id` read them, and nothing writes them. |
| Step | A step has an id, a name, who staffs it, and its instructions. `assignee` steps use the task's assigned agent. `factory` steps use the agent in the factory's `factory_step_agents` row for the step, or the assignee while there is none. The row cascades away with its factory or its agent. Only a `factory` step can have one. |
| Run and visit | A factory run is still one row in `runs`, with one branch and one worktree. Its step visits are rows in `run_steps`, keyed by run and visit number. Each visit is a fresh agent session in the same worktree, under the visit agent's own levels and rules. The run holds one slot for every visit, so the limits count it once whether it is running or waiting. A run started by hand has no visits and works as before. |
| Brief | Each visit gets the task's brief, the step's name, round, and instructions, the note the previous visit handed over inside `<note>` tags marked as information, the diff against the default branch's merge base (cut at 60,000 characters), and how to finish. The diff and the note are how review sees the work. There is no artifacts table yet. |
| Outcome | Only the `report_outcome` tool reports an outcome. Its input is a zod enum of the outcomes the visit's step offers, plus a note. It writes only to the run's open visit. Issue text, transcript text, or a commit message cannot move a run. The tool is `mcp:honeypot`, which every subject allows at start, so reporting never asks. A visit that ends without a report fails the run with `agent_failed`. |
| Handoff | After the visit's agent ends, Honeypot commits what it left, as before, with `Honeypot-Step: <step>` in the message. Then one `db.commit` writes the visit's `handoff_to`, `head`, and `ended_at`, and in the same commit inserts the next visit or ends the run. The key (run, visit) and the open-visit check make a second write fail, so a handoff is never written twice. The `run.handoff` event follows it. |
| Fix rounds | `factories.fix_rounds`, 0 to 10, defaults to 2. When the next visit would be a step's visit number fix rounds plus two, the handoff still records that visit, never started, and the run ends `failed` with the new reason `fix_rounds`. The recorded visit is where a retry starts, with the reviewer's note. The message names the step that sent the work back and how many times. A review loop therefore ends after at most 2 × (fix rounds + 1) visits. |
| Restart | A run that was `running` ends `interrupted` at the next start, as before, and its task is blocked. Its visit rows stay as they were. |
| Retry | Retry still starts a new run, so a run still ends once. Pickup reads the blocked run's last visit and starts the new run at that visit's step, from that visit's base commit, with the note it was handed. The new run's `resumed_from` names the blocked run. The count of fix rounds starts again. A blocked run with no visits starts at the entry step from the default branch. |
| Transcript | `run_parts.visit` tags each part with its visit. The task pane groups the transcript per step visit and shows each visit's report. |
| Web | A step track on each task in the Tasks view and on the Overview, the ledger's handoff entries, a Steps table and a fix rounds field in the factory's Settings, and a read-only Workflows page. |
| Migration | `0015_workflows` adds three tables and four nullable or defaulted columns with `ALTER TABLE`. No table is rebuilt, and every row stays. Old runs have no visits and read as before. |

## Consequences

- A task's pull request opens only after a review agent approved the change. A task can take up to three times as long as before with the default two fix rounds, and each visit spends its own tokens.
- The review agent starts from the diff and the note, then reads the worktree with its own tools. It can edit files and the edits are committed as its visit. The seed's instructions ask it not to.
- A blocked review retries at review, so the owner does not pay for implement again. A blocked implement in round 2 retries implement with the reviewer's note.
- An agent that never calls `report_outcome` fails its run. Claude follows the brief's "How to finish" well, but a weaker model may not.
- Every factory follows the seed. Choosing a workflow per task waits for playbooks.
- The pickup ordering by `startedAt` that ADR 0008 set is unchanged. A run is still the unit the queue and the limits see.

## Alternatives considered

- **One run per step.** Each step would get its own run, branch, and worktree. The limits, the queue, the pull request, and the Inbox all key on a task's newest run, so every one of them would need to learn about chains of runs, and a review would need the other run's worktree.
- **Read the outcome from the agent's last message.** Text that an issue planted could steer the run. A tool with an enum cannot be faked by text.
- **Resume the interrupted step by itself after a restart.** The owner decided nothing restarts by itself, and an action that was cut short may have half run.
- **Store handoffs in their own table with artifacts.** Nothing produces artifacts yet. The handoff columns on the visit row hold what it needs, and an artifacts table can join on (run, visit) later.
- **A count of step visits per run, as the prototype showed (12).** Fix rounds says what the owner means, and the visit limit follows from it.
