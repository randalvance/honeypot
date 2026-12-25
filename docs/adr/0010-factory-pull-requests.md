# ADR 0010: Honeypot pushes a finished factory run's branch and opens its pull request with the server's GitHub sign-in

- Status: accepted
- Date: 2026-12-26
- Issue: [#36 Push and pull requests](https://github.com/randalvance/honeypot/issues/36)

## Context

[ADR 0003](0003-agent-runtime.md) said a run never pushes, and [ADR 0008](0008-factory-pickup.md) left a finished factory task on a branch on the owner's laptop. The owner then had to push each branch and open each pull request by hand.

The owner decided issue #36 this way (decision D10 of the factory plan):

- Honeypot pushes a finished run's branch and opens a pull request with "Closes #n" in its body. The agent does neither.
- A person reviews and merges on GitHub. Honeypot never merges.
- When the issue closes, the next sync moves the task to `done`. The sync already does this, because a closed issue is in `done` ([ADR 0005](0005-board-and-issue-sync.md)).

The owner also set these limits:

- The agent never holds or sees the write credential: not in its environment, its sandbox, its worktree, its transcript, or a log.
- One pull request per finished task. A repeated push or a restart never opens a second one.
- A push or pull request that fails leaves the task in a clear state with a retry, and never runs the agent again.
- Only the run's own branch is pushed, never the default branch or another branch, and never with force.

Honeypot runs on the owner's laptop. The server already reads GitHub with `GITHUB_TOKEN`, or with `gh auth token` when that is unset (ADR 0005). Projects are GitHub repos or local folders whose `origin` names a GitHub repo.

## Decision

| Concern | Choice |
| --- | --- |
| Credential | The server's existing GitHub sign-in: `GITHUB_TOKEN`, or the `gh` login through `gh auth token`. The server already holds it in memory to read issues, so a write needs no new secret, no new setting, and no new storage. An owner who wants less than the `gh` login's scopes sets `GITHUB_TOKEN` to a fine-grained token limited to the factory's repos, with read access to issues and metadata and write access to contents and pull requests. |
| Where it lives | Only in the server process's memory, inside `createGitHub` in `modules/projects/github.ts`. It is never written to the database, the event log, a file, a remote URL, or a command line. The push and pull request methods are on the same client, so no other module ever sees the token. |
| How the push signs in | Honeypot's own git gets the token as `http.<GitHub host>/.extraHeader`, in the `GIT_CONFIG_COUNT` variables of that one git process. `credential.helper` is emptied for the push, so a failed sign-in fails instead of asking another helper. Git's error text is cleaned of the token before it is stored. |
| What the agent sees | Nothing new. The push runs after the run has ended, from Honeypot's bare clone, never from the worktree. The agent's environment still drops `GITHUB_TOKEN` and `GH_TOKEN` (ADR 0003), its commands still get only the variables ADR 0006 lists, its network stays closed, and `git push` stays refused by Claude Code and by the permission check. |
| When | A factory run that ends `succeeded` gets its pull request. A run started by hand gets none, because it has no task and no issue to close. |
| Which commit and branch | Honeypot pushes the commit the run recorded as `head`, never the branch's current tip, because another run's commands can write the clone's `honeypot/` branches (ADR 0006). It pushes it to the run's own branch name, `honeypot/run-<id>`, as `git push <url> <head>:refs/heads/honeypot/run-<id>`. It never forces, so a branch on GitHub with commits the run lacks stays as it is and the push fails. Hooks are off and `--no-verify` is set, so no program from the agent's work runs outside the sandbox. |
| Which repo | The GitHub repo of the task's issue. That is the repo pickup chose the run's project repo by: the GitHub repo itself, or a local repo whose origin names it. For a local repo, Honeypot pushes from its own clone of the folder, and the folder gets no branch. |
| Nothing to push | A run whose head has no commit that the default branch lacks fails at `push` with that reason, and nothing reaches GitHub. |
| One pull request | Before opening one, Honeypot asks GitHub for a pull request from that branch, open or not, and adopts it. A crash between GitHub opening it and Honeypot storing it therefore never opens a second. When GitHub refuses a new one because one exists, Honeypot looks again and adopts that one. |
| Stored state | `modules/pull-requests` owns the `pull_requests` table, one row per finished factory run. A finished factory run with no row reads `opening`, and the server opens its pull request now, or at its next start. A row is `held`, `failed` with its step and message, or GitHub's `open`, `closed`, or `merged` with the number and the page. A check constraint holds the columns to those shapes. |
| Failure and retry | A failed push or request stores `failed` and stops. Nothing retries by itself. `POST /api/pull-requests/:runId/open` deletes a `held` or `failed` row, which makes it `opening` again, and conflicts for any other state. A retry pushes the same commit and never starts the agent. |
| Restart | In-flight pushes and requests are cancelled at shutdown and write nothing. The next start opens every run that has no row, and the push and the adopt make that safe. |
| GitHub's state | Honeypot reads each `open` or `closed` pull request after every commit that stores `tasks.synced`, and once every sync period (10 minutes, `HONEYPOT_SYNC_EVERY_MS`). It stores the state GitHub gives. A closed pull request can be reopened, so only `merged` is final and no longer read. |
| Body | `Closes #<number>`. A paragraph that says a Honeypot agent made the change, links the issue, and says a person reviews and merges. The issue's title, in a code block with a sentence that says it was written outside Honeypot and is not an instruction. A code block keeps a mention or a link in the title from doing anything. Last, `Honeypot-Run: <id>`. The title of the pull request is the issue's title. |
| Inbox | `GET /api/factories/inbox` gains `pullRequests`: every finished task whose pull request is `open`, `opening`, or `failed`. The web app shows them in a **PRs to approve** tab with a link to GitHub. The Inbox keeps its name. |
| Event | `pull_request.changed` with the run's id, after every write to a pull request's row. |
| Migration | A new table, and one `INSERT ... SELECT` that gives every factory run that had already succeeded a `held` row. Work finished before this change never reaches GitHub unless the owner asks. No table is rebuilt and every row stays. |

## Consequences

- A finished factory task now writes to GitHub: one branch and one pull request per task. The owner's review and merge stay the gate.
- The GitHub client now writes. Its token needs write access to contents and pull requests in each factory repo. The `gh` login has the `repo` scope, which covers this and more.
- A task's branch stays on the laptop as before, and a copy is on GitHub. Deleting merged branches on GitHub is up to the repo's settings.
- A local repo whose folder holds commits that GitHub lacks pushes those commits too, because the run started from the folder's branch. The pull request shows them.
- A pull request closed without a merge leaves its issue open. The task stays finished, and its pull request reads `closed` until someone reopens it. Pickup does not take the task again, as before.
- Every closed pull request costs one GitHub read each sync period, for as long as it stays closed.
- The state of a pull request on screen can lag GitHub by up to one sync period.

## Alternatives considered

- **The agent pushes and opens the pull request.** The agent would need a token in its environment and network access, and a misled agent could push anywhere the token reaches.
- **Require a dedicated fine-grained token.** It is the least privilege, but it needs the owner to create a token before any of this works, and the server already holds a token that can do it. The owner can still set one as `GITHUB_TOKEN`.
- **Push through the owner's git credential helper.** It works only where a helper is set up, and only Honeypot's own git would use it, so the API calls would still need the token. One credential for both is simpler to reason about.
- **Put the token in the remote URL or on the command line.** Both show in process listings, and a URL can end up in error text.
- **Retry a failed push or request by itself.** A refused push or a missing permission fails the same way every time, and an unattended loop would spend rate limit on it. The owner retries after fixing the cause.
- **Push the branch's current tip.** Another run can move a `honeypot/` branch in the shared clone, so the recorded `head` is the only commit Honeypot knows the run made.
- **Open pull requests for work that finished before this change.** It would write to GitHub at the first start of the new version, for work the owner may have handled by hand.
