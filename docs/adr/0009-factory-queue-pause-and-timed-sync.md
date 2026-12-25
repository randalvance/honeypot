# ADR 0009: The owner orders the queue, pauses every factory, and takes tasks out, and a factory's board syncs on a timer

- Status: accepted
- Date: 2026-12-25

## Context

[ADR 0008](0008-factory-pickup.md) let a factory start runs for assigned ready tasks. It left out what the owner needs once work runs without them: changing the order of the queue, stopping everything at once, stopping one task, and seeing new GitHub labels without pressing Sync. The owner set these rules:

- Retry puts a task first in the queue, and never gets around a limit.
- A run that waits on the owner holds its slot.
- Turning a factory off, or Pause all, lets live runs finish and starts nothing new.
- Stop cancels the run, and the task leaves the factory until a person assigns it again.
- The sync stays one way, from GitHub.
- The board syncs every 10 minutes while its factory is on.

## Decision

| Concern | Choice |
| --- | --- |
| Queue order | A task's place is a number. A task nobody moved takes the id of its newest `assigned` activity entry, which is how ADR 0008 ordered the queue. A move stores a place for the moved task only, halfway between its new neighbours, in `factory_queue_ranks`, keyed by factory and task, because a task on two boards sits in two queues. Retry stores a place just ahead of the queue's first task. A stored place names the assignment it was made for, so assigning the task again drops it, and nothing else ever deletes it. Pickup reads the places in the same commit as the runs it inserts. |
| Old retries | A retry stored before this change has no place, and neither has a retried task that a person assigned again. Each still sorts ahead of every assigned task, oldest retry first by the order the retries were stored in, not by their times. |
| Pause all | A `paused` column on the one `factory_settings` row, false by default. Pickup returns nothing while it is set, and every factory that is on reads `paused`. Like the switch, it ends no run. Pickup reads it from the database each time, so another server on the same file honours it. |
| Take out and Stop | One request. It unassigns the task through the boards store first, then records a row in `factory_take_outs` for the task's newest factory run, then cancels that run if it is live. A failed run with such a row no longer blocks its task, so a later assignment queues the task as if it never ran. A finished task cannot be taken out. Doing the unassign first means a stop between the steps leaves the task out of the queue, so nothing restarts it. |
| Stop in a request card | On the factory's task pane, a request card's Stop task does the factory's Stop. The Inbox and the run page keep the card's own stop, which cancels the run and leaves the task blocked. |
| Timed sync | The factories store checks every tenth of the sync period. A board whose factory is on syncs when the period has passed since its last sync, failed or not, and since this process last started one, and after any rate limit's reset time. It calls the same `boards.sync`, which joins a sync in flight and stops at a spent rate limit. Pause all does not stop it. The period is 10 minutes. `HONEYPOT_SYNC_EVERY_MS` changes it, for trying it by hand. |
| Ledger | Worked out on every read from the factory's runs (started, finished, blocked), its retries, its take-outs, and the `factory.changed` events. That event gains optional `on` when the switch changes and `paused` when Pause all does. A ledger shows 30 entries. |
| Inbox | `GET /api/factories/inbox` lists every blocked factory task and the 20 newest finished ones. The Inbox shows them in Blocked and Finished tabs beside the requests. It keeps its name. Whether it becomes the Action Center is still open. |
| Migration | Two new tables and one `ALTER TABLE ... ADD` with a default, so no table is rebuilt and every row stays. |

## Consequences

- Pickup still holds no state of its own. Order, pause, retries, and take-outs are all rows that pickup reads in the commit that claims a task.
- Nothing restarts by itself after a restart. A run that a restart interrupts still leaves its task blocked, and a taken-out task stays out.
- A board whose factory is on makes one GitHub read per repo every 10 minutes, plus the reads a sync already makes for closed issues.
- A finished task stays in the Inbox's Finished tab until 20 newer ones push it out. There is no dismiss yet.

## Alternatives considered

- **Store the whole queue's order on every move.** Simple to read, but it stores a place for tasks nobody moved, and a task assigned later would need a place too.
- **Store "before task X" for a moved task.** Breaks when X leaves the queue.
- **Make Stop only cancel the run.** The task would show blocked, and the owner would need to unassign it and retry it. The owner chose that Stop takes the task out.
- **Pause per factory.** The switch already does that. Pause all is one action for every factory.
- **A ledger table.** It would repeat what the runs, the retries, the take-outs, and the event log already record.
- **Webhooks for the sync.** Honeypot runs on localhost and has no public URL.
