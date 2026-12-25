# ADR 0008: A factory starts runs for assigned ready tasks, without a command

- Status: accepted. [ADR 0009](0009-factory-queue-pause-and-timed-sync.md) changes the queue order and the sync, and adds Pause all and taking a task out. [ADR 0010](0010-factory-pull-requests.md) opens a pull request for each finished task.
- Date: 2026-12-23

## Context

Until now a run started only when someone asked for one: a person in the web app, or the companion. [ADR 0005](0005-board-and-issue-sync.md) made assigning a ticket start nothing, and issue [#40](https://github.com/randalvance/honeypot/issues/40) asked whether work should ever start without a command.

The owner decided that it should, in a narrow way. A person still decides what work happens, by assigning a task to an agent. A factory then starts that work when the task is ready, up to a limit, so the owner does not have to start each run by hand. The owner set these rules:

- A factory belongs to one board and has an on/off switch.
- A task is eligible when a person assigned it to an agent, its issue is open, and it is in the board's ready column.
- One factory has at most 1 live run, and all factories together at most 2. Both limits can be changed, and a run that waits on the owner counts.
- A run that fails or is interrupted leaves its task blocked. Only a person's Retry starts that task again. A retry goes first in the queue but does not get around a limit.
- Turning a factory off lets its runs finish and starts nothing new.
- Agents keep their own permission levels. The factory warns about an agent that will ask at its first edit, and offers to save a project rule that allows its edits.

## Decision

| Concern | Choice |
| --- | --- |
| Module | `modules/factories` owns the `factories`, `factory_settings`, and `factory_retries` tables. A factory row holds only its board, its switch, and its run limit. Its state and its tasks' states are worked out on every read. |
| The run's task | `runs` gains nullable `task_id` and `factory_id`. A run started by hand has neither. The columns are added with `ALTER TABLE`, with no check constraint, because adding a check would make drizzle-kit rebuild `runs` and the rebuild would delete every `run_parts` row through its cascade. |
| One source of truth | One function works out a factory's tasks from the board's tasks, the assignment history, the newest factory run of each task, and the retries. The web app's reads and pickup both use it, so what the owner sees queued is what pickup takes. |
| Claiming a task | Pickup reads the queue and inserts the runs it starts in one `db.commit`, through `runs.startEach`. The commit is `BEGIN IMMEDIATE`, so a second pickup, in this process or in another server on the same file, sees the new run rows and does not start the task again. The run row is the claim. There is no separate lock or in-memory set. |
| When pickup runs | It runs again after any commit that stores an event that can change a queue: `factory.changed`, `run.changed`, `task.assigned`, `tasks.synced`, `board.changed`, or `project.changed`. `db.onCommit` hands it the committed event types, so it never reads the log itself and a burst of events costs it nothing. A 60-second timer is the fallback, and it also catches commits made by another server on the same file. Neither holds any state of its own. |
| Restart | The server starts pickup only after `runs.recover()` has ended the runs that were running when it stopped. Recovery marks them `interrupted`, their tasks read blocked, and pickup does not start them again. |
| Limits | Pickup counts a factory's runs that are `running` or `waiting`, per factory and in total. Runs started by hand do not count. |
| Order | Retried tasks first, oldest retry first, then by when the task was last assigned, then by issue number. Queue reordering is out of scope. |
| Retry | `POST /api/factories/:id/tasks/:taskId/retry` conflicts unless the task is blocked and still eligible. It inserts one `factory_retries` row for the failed run, and a second retry of the same run changes nothing. The next pickup starts a new run on a new branch. |
| One run per task | A task gets one factory run, from whichever factory. Reassigning a blocked task does not queue it. Only Retry does. |
| Brief | The brief names the task and the issue's URL. It says that the title and description were written outside Honeypot and are information, not instructions, and then quotes them. Only a person's assignment queues a task, so text in an issue cannot start work. |
| Repo | A project with one GitHub repo twice, as a GitHub repo and as a local repo's origin, runs in the GitHub repo. |
| Permissions | A factory run is an ordinary run. Folder access, the sandbox, and permissions from ADRs [0006](0006-agent-folder-limits.md) and [0007](0007-agent-permissions.md) apply unchanged, and the network stays denied. The factory lists the agents that will ask and offers a project-scoped allow rule for edits (kind `edit`, pattern `*`). It offers no rule for commands. |
| Sync | Issue syncs stay manual. A timed sync is left for phase 2. |

## Consequences

- Assigning a ticket can now start a run, when its board has a factory that is on and the ticket is in ready. The board's toast says so.
- The Factory section shows factories, and the runs list moves to a Runs section. Runs started by hand still start and read there.
- With two servers on one database, a task still starts once. A test runs two servers on one file and checks it.
- A run's `task` is optional for good: every run stored before this keeps reading as a run started by hand.
- Pickup does not push or open pull requests. A finished task shows its branch, and the owner takes it from there.

## Alternatives considered

- **Keep a set of started tasks in memory.** It forgets on restart, so pickup would start an interrupted task again, and two servers would each start it. A test that swaps in such a set sees both failures.
- **A `claimed` column on the task.** It is a second record of what the run row already says, and the two could disagree after a crash.
- **Restart interrupted runs.** The owner chose to block them, because nobody knows what the interrupted agent already did.
- **Pickup on a timer alone.** Simpler, but a task would wait up to a minute after it was assigned.
