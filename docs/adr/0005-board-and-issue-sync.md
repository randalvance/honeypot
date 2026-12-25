# ADR 0005: Boards show tasks that an issue sync copies from GitHub, one way

- Status: accepted. [ADR 0008](0008-factory-pickup.md) changes one part: a factory that is on starts a run for an assigned ticket in ready. [ADR 0009](0009-factory-queue-pause-and-timed-sync.md) changes another: a board whose factory is on syncs on a timer. [ADR 0010](0010-factory-pull-requests.md) adds writes to the GitHub client: it pushes a finished factory run's branch and opens its pull request. The issue sync still only reads.
- Date: 2026-12-19
- Epic: [#8 Board: tasks and GitHub sync](https://github.com/randalvance/honeypot/issues/8)

## Context

Epic #8 asks for a kanban board of tasks that mirror GitHub issues. It also asks for a two-way sync of task status with the Status field of a GitHub Projects board, and for runs that move tasks.

The owner tried a prototype of the board in `apps/prototype` and then set a smaller scope for phase one. A board has a name and links one or more projects. Issues come in from GitHub and nothing goes back. Tickets move only on GitHub, so the board is a read-only view of where the work stands there. What sets the column of an open issue is its labels, and which labels is a setting. The one thing a person changes on the board is which Honeypot agent a ticket is assigned to.

Issues [#39](https://github.com/randalvance/honeypot/issues/39) and [#40](https://github.com/randalvance/honeypot/issues/40) ask what a drag does and whether work starts without a command. This version has no drag, and assigning a ticket starts nothing.

## Decision

One module, `apps/server/src/modules/boards`, owns boards, tasks, and the issue sync.

| Concern | Choice |
| --- | --- |
| Board | A board is its own row with a name, its status labels, and links to one or more projects. A project can be on several boards. A board stores no tasks. It shows the tasks of its projects. |
| Task | One row for each pair of project and issue, unique on the project, the repo key ignoring case, and the issue number. Two projects that share a repo each get their own task for an issue, because a task has one project and an agent reaches only its own project's tasks. |
| Status | No row stores a status. `columnOf` in `status.ts` is the one place that works it out, from the task's stored issue state and labels and the board's status labels. A closed issue is in `done` whatever its labels. Any other issue is in the furthest status that one of its labels names, or in `backlog` when none does. |
| Status labels | A board maps each of the five statuses to zero or more GitHub label names. A label names one status on a board. Names compare ignoring case, as on GitHub. The web app starts a new board with `status: ready`, `status: in progress`, and `status: in review`, and a person can change them when creating the board and later. Honeypot reads labels and never creates or changes one. |
| Moving a ticket | Nothing in Honeypot moves a ticket. There is no drag, no menu, and no endpoint that sets a status. A person changes the issue's labels or closes it on GitHub and then syncs. Saving a board's status labels changes the column of its tasks at once, with no sync, because the column is worked out on every read. |
| Direction | GitHub to Honeypot only. The GitHub client sends `GET` requests and nothing else. The sync copies the title, body, labels, assignees, open or closed state, the time of the last change, and the issue's URL. |
| Local repos | A local repo syncs the issues of the GitHub repo that its `origin` remote names, when that remote is on the host in `GITHUB_SERVER_URL`. The projects module reads the remote with `git remote` and `git remote get-url origin`, through the same wrapper as its other reads of the folder: no hooks, no optional locks, no network. It stores the result on the project's repo as `origin`: a GitHub repo as `owner/name`, no remote, or another host by host name only. A user name or a token in the remote URL is never stored. |
| When the origin is read | When the repo is added, and again at the start of every sync, which stores a change before it reads GitHub. Reads between syncs use the stored origin, so the board, the task list, and the agent tools agree without running Git. A folder that cannot be read keeps its stored origin, and the sync reports `folder_unreadable` for it. |
| A changed origin | The stored origin decides which tasks a project shows. After the origin changes, the next sync imports the new repo's issues and the old repo's tasks leave the board. Their rows stay, as for a detached repo, so pointing the origin back returns the same tasks with their assignments. A remote that changes only its protocol, its `.git`, or its casing names the same repo. |
| One repo, two ways | A sync reads each GitHub repo once, by lower-case key, whether a GitHub repo or a local origin names it. A project that has both gets one task for each issue. Two projects still get one task each. |
| Nothing to sync | A local repo with no origin, or an origin that is not a repo on the GitHub host, syncs nothing. The board keeps a notice for each such repo with the reason and the fix, and **Sync now** stays enabled because a sync is what reads the origin again. A sync that finds no GitHub repo at all answers `conflict`. |
| What a sync reads | For each GitHub repo of the board's projects: every page of `GET /repos/{owner}/{repo}/issues?state=open`, without the entries that carry `pull_request`. A task whose issue has left that list was closed, deleted, or transferred, so the sync reads that one issue by number to learn which. A task that already reads closed or missing is not read again. |
| Missing issues | An issue that GitHub answers 404 or 410 for, or redirects to another repo, reads `missing`. The task keeps the labels it had, so it stays in its column. Nothing deletes a task. |
| Unit of work | One repo. The sync reads a repo completely and then writes all of that repo's tasks in one commit, for every project that has the repo. A repo that fails writes nothing, so its tasks keep what they had. |
| Two syncs at once | A second sync of a board joins the one in flight. Two boards that share a repo share one read of it, keyed by the repo key in lower case. A repo is never read twice at the same time, so an older answer cannot overwrite a newer one. |
| Failures | Each repo ends as synced or as one of `auth_expired`, `rate_limited`, `repo_unreadable`, and `github_unavailable`. After an expired sign-in or a spent rate limit the sync stops asking GitHub and fails the remaining repos the same way. The board stores the failures of its last sync and reads `failed` until a sync reads every repo. |
| Sign-in | The server reads the GitHub token at start. When GitHub rejects it, the client reads `GITHUB_TOKEN` or `gh auth token` again and retries once, so `gh auth login` fixes a failed sync without a restart. |
| Sync state | `syncing` lives in memory and is never stored, so a server that stops mid-sync leaves nothing to recover. `lastSyncedAt` and the last failures are columns on the board. |
| Idempotence | A sync compares each issue with its task and writes only a difference. With no change on GitHub it writes no task field and no activity. It does clear `synced`, the mark that shows what the sync before did, because that mark describes the last sync only. |
| Assignment | `PUT /api/tasks/:taskId/agent` assigns a task to one agent or to none. It is a column on the task, so every board shows the same agent. It is apart from the issue's GitHub assignees in the data and on screen, and it is never written to GitHub. The sync does not touch it. The column's foreign key sets it to null when the agent is deleted, so the task stays and reads as unassigned. Assigning appends an `assigned` or `unassigned` entry with the actor and the time to the task's activity, and starts no run. |
| Activity | Each task keeps what every sync changed and every assignment, in order. An entry about an agent keeps the agent's name as it was. |
| Detached repos | A board shows a task only while its project still has the task's repo. The row stays, so attaching the repo again brings the task back. |
| Agent tools | A chat or a run on a project that a board links gets two tools from an in-process MCP server named `honeypot`: `list_tasks` and `get_task`. Both only read. The tool set is built for one project and holds that project, so no input can name another project's task. A task lists its column on each board that links the project, with the board's name, and `list_tasks` can keep only the tasks assigned to the calling agent. |
| Issue text | Titles, descriptions, labels, and assignees are written outside Honeypot. The tools return them as fields of a JSON result with a note that they are data, and the session's instructions say the same. The web app renders a description as Markdown through the component that renders chat text, which shows no raw HTML and blocks images and unsafe links. |
| Events | `board.changed`, `tasks.synced`, and `task.assigned`. `task.assigned` carries the task, its project, and the agent, and tells the web app to read the task again. |

## Consequences

- Epic #8 loses the GitHub Projects sync, its conflict rule, and its `project` token scope. A `repo` scope that can read issues is enough. A public repo needs no scope.
- The board cannot be used to plan work that GitHub does not show. A team that does not label its issues sees every open issue in `backlog`, and the board says so and points at its status labels.
- The same ticket can sit in different columns on two boards. An agent sees each board's column with the board's name.
- `PRODUCT.md` says every surface other than the companion observes or prepares. The board observes, with one exception: a person assigns a ticket to an agent on the board without the companion. Assigning records the choice and starts nothing.
- An agent in a chat reads its project's tickets directly, without the companion in between.
- The server name `honeypot` is taken. A profile that names its own MCP server `honeypot` loses it in a session that has the board tools.
- The first sync of a repo costs one request for each 100 open issues. Later syncs add one request for each issue that closed since the last one. A repo with more than 10,000 open issues fails to sync.
- An edit to a closed issue does not reach its task until the issue is open again. Its column does not depend on that, because a closed issue is in `done`.
- The labels a board offers are the ones on its projects' tasks. A label that no synced issue carries has to be typed.
- A repo that two projects share shows each issue twice on a board that links both.
- Nothing runs the sync on a timer, and no webhook starts it.
- The board shows a changed origin only after the next sync, because nothing reads the folder between syncs.
- A local repo's origin is the remote as typed, and Honeypot does not ask GitHub for the repo's current name. After a repo is renamed on GitHub, a remote that still has the old name keeps its tasks, because GitHub redirects. A remote changed to the new name counts as another repo, so its issues arrive as new tasks without the old assignments.
- An SSH host alias from `~/.ssh/config`, such as `git@github-work:owner/name`, reads as another host. The notice names the alias and asks for a remote on the GitHub host.

## Alternatives considered

- **Treat a local project as having no GitHub repo.** The first version did. A person who added their checkout of a GitHub repo got a board whose sync was disabled, with no way forward except adding the repo a second time.
- **Read the origin on every read of a board.** The board would follow the folder at once, but each list of boards and each agent tool call would run Git, and the tasks shown could change with no sync and no activity entry.
- **Key a local repo's tasks by its folder path.** A changed remote would then mix two repos' issues under one key, and a project with both the folder and the GitHub repo would get each issue twice.
- **Two-way sync with GitHub Projects**, as epic #8 describes. It needs a conflict rule and a wider token scope, and the owner chose a one-way read for phase one.
- **Status kept in Honeypot and moved by hand**, as the prototype did. The owner chose to move tickets on GitHub only, so the board cannot disagree with the issue tracker.
- **The Status field of a GitHub Projects board as the column.** It needs the `project` scope and one GitHub project for each board. Labels need neither.
- **One set of status labels for all boards.** It would keep one column for each ticket everywhere, but two teams that label differently could not share a server.
- **A stored status that each sync rewrites.** Saving new status labels would then move nothing until the next sync, and one task could not have a column for each board.
- **One board for each project.** It cannot show the tasks of two projects together, and the approved prototype does.
- **Read `state=all` with `since`.** One request would find closed issues too, but a deleted or transferred issue never appears in that list, and a clock difference with GitHub could skip a change.
- **Delete the task when its issue closes.** The task's history and its assignment would be lost.
- **Keep a deleted agent's assignment as a name with no agent.** The ticket would look assigned to someone who cannot work on it.
- **Store `syncing` on the board row.** A crash would leave the board syncing forever, and a restart would need a recovery step like the one for runs.
