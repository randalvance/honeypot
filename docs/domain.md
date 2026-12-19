# Honeypot domain model

This page defines the words Honeypot uses and the data shape behind each one. Code, issues, and agent prompts use these names and no synonyms.

## Glossary

| Term | Meaning |
| --- | --- |
| Dark factory | The whole Honeypot system. It turns tasks into software work that agents do. |
| Companion | The one every command enters through. It picks a playbook for a task and delegates the work to agents through a workflow. The companion is not an agent. |
| Agent | A worker that the companion delegates to. Each agent has its own system prompt, skills, MCP servers, and memory. |
| Agent profile | The configuration the companion or an agent runs with. It holds a system prompt, skills, and MCP servers. The companion and every agent have one. |
| Skills library | The folder on the server's disk that holds the skills a profile can list. Each skill is an Agent Skills folder with a `SKILL.md`, and a profile names it by its folder name. |
| Memory note | One markdown note in an agent's memory. An agent reads its notes at the start of a run and can append to them. The companion has no memory. |
| Project | The owner of a body of work. A project has one or more repos and context. |
| Repo | A Git repo that a project works in. It is a GitHub repo or a local repo. |
| Local repo | A Git repo in a folder on the server's disk. Honeypot reads it and never writes to it. |
| Origin | What a local repo's `origin` remote names, as Honeypot last read it: a GitHub repo, no remote, or somewhere else. An issue sync reads the issues of a GitHub origin. |
| Repo key | One repo's identity: `owner/name` for a GitHub repo and the folder's path for a local repo. |
| Repo source | What a person types to name a repo: `owner/name`, a GitHub URL, or an absolute folder path. |
| Repo inspection | What Honeypot reads about a repo source before it is added: the repo it names, the projects that already have it, and a local repo's uncommitted changes. It writes nothing. |
| Artifact | A file, link, or note that an agent produces in a run. A handoff carries it to the next agent. Artifacts arrive with workflows. |
| Context | Standing knowledge about a project, such as conventions and architecture notes. Every agent that works on the project receives it. |
| Task | One GitHub issue of a project repo, as Honeypot last read it. It copies the issue's title, body, labels, assignees, and state. It has no status of its own. The web app calls a task a ticket. |
| Issue sync | The one-way copy of GitHub issues into tasks. It reads GitHub and never writes to it. |
| Status labels | A board's setting that says which GitHub labels name each task status. |
| Assignment | The agent a person assigned a task to. It lives in Honeypot only, apart from the issue's GitHub assignees. |
| Playbook | A strategy for one kind of task. It names the tasks it fits, the workflow that runs them, and the brief each step's agent receives. |
| Workflow | How work moves between agents. It lists the steps, the agent at each step, and the allowed transitions between steps. |
| Step | One step in a workflow. One agent staffs it. |
| Outcome | The label an agent reports when it finishes a step, such as `approved` or `changes_requested`. The outcome selects the next transition. |
| Transition | An allowed move from one step to the next step, or to the end of the run, for one outcome. |
| Run | One execution of work in a project repo, in its own git worktree and branch. Until workflows arrive, a run is one agent working one brief. The workflows epic makes a run execute a workflow for one task. |
| Brief | The instructions an agent receives for one run, such as "add a line to the README". |
| Runtime adapter | The part of Honeypot that runs an agent for a run or a chat turn. The Claude Agent SDK is the first one. The tests use a stub that appends the brief to the README and echoes chat turns. |
| Folder access | The folders one run or one chat turn may touch: the ones its agent reads and writes, the ones it only reads, and git's own storage for the run's branch. Every other folder on the machine is closed to the agent. |
| Transcript part | One structured output item from an agent turn. It is a text block, a reasoning block, a tool call, or a tool result. Both runs and chat messages record transcript parts. |
| Chat | A multi-turn conversation with the companion or an agent. A chat may attach a project and a repo, and it resumes its Claude session across turns. |
| Chat message | One user prompt or assistant reply inside a chat. Each message holds ordered transcript parts and a status. |
| Permission subject | Whose permissions apply: the companion, or one agent. Levels and rules belong to one subject. |
| Action kind | What a tool call does, as permissions see it: read, edit, command, commit, network, other, or the tools of one MCP server. |
| Level | What happens when a subject wants to do one kind of action: Allow, Ask, or Deny. Every subject has a starting level for each kind. |
| Permission rule | A saved exception to a level. It allows or denies one kind of action whose target matches a pattern, for one subject, everywhere or in one project, chat, or run. |
| Permission request | One tool call that stopped to ask its owner. It waits until it is answered or withdrawn, however long that takes. |
| Answer | What a person decides on a request: allow once, always allow with a rule, deny, deny with a note, or stop the task. |
| Permission decision | One line of history: an action that was allowed, denied, or cancelled, and who or what decided. |
| Inbox | The list of every request that waits for an answer. |
| Handoff | A recorded transition inside a run. It carries the artifacts from one agent to the next. Handoffs arrive with workflows. |
| Board | A named kanban view of the tasks of one or more projects, with one column for each task status. Its status labels decide each task's column. A project can be on several boards. |
| Factory view | The live view of runs. It shows each agent at work and each handoff to the next step. |

## Data shape

The sketch below is TypeScript. Field names can change during implementation. The relationships between the types are the contract.

```ts
type Brand<T, B extends string> = T & { readonly __brand: B };

type ProjectId = Brand<string, "ProjectId">;
type ArtifactId = Brand<string, "ArtifactId">;
type ContextId = Brand<string, "ContextId">;
type AgentId = Brand<string, "AgentId">;
type MemoryNoteId = Brand<string, "MemoryNoteId">;
type SkillRef = Brand<string, "SkillRef">;
type WorkflowId = Brand<string, "WorkflowId">;
type StepId = Brand<string, "StepId">;
type PlaybookId = Brand<string, "PlaybookId">;
type TaskId = Brand<string, "TaskId">;
type PermissionRuleId = Brand<string, "PermissionRuleId">;
type PermissionRequestId = Brand<string, "PermissionRequestId">;
type BoardId = Brand<string, "BoardId">;
type RunId = Brand<string, "RunId">;
type ChatId = Brand<string, "ChatId">;
type ChatMessageId = Brand<string, "ChatMessageId">;
type Outcome = Brand<string, "Outcome">;
type RepoKey = Brand<string, "RepoKey">;

interface Project {
	id: ProjectId;
	name: string;
	repos: [RepoRef, ...RepoRef[]];
	context: ContextEntry[];
}

type RepoRef =
	| { kind: "github"; owner: string; name: string; defaultBranch: string }
	| { kind: "local"; path: string; name: string; defaultBranch: string; origin?: LocalOrigin };

type LocalOrigin =
	| { kind: "github"; repo: string }
	| { kind: "none" }
	| { kind: "elsewhere"; host?: string };

type RepoSource =
	| { kind: "github"; repo: string }
	| { kind: "local"; path: string };

type RepoInspection =
	| { kind: "github"; repo: Extract<RepoRef, { kind: "github" }>; usedBy: Pick<Project, "id" | "name">[] }
	| { kind: "local"; repo: Extract<RepoRef, { kind: "local" }>; uncommitted: number; usedBy: Pick<Project, "id" | "name">[] };

type Artifact =
	| { kind: "file"; id: ArtifactId; name: string; mediaType: string; size: number; producedBy?: RunId }
	| { kind: "link"; id: ArtifactId; url: string; producedBy?: RunId }
	| { kind: "note"; id: ArtifactId; title: string; body: string; producedBy?: RunId };

interface ContextEntry {
	id: ContextId;
	title: string;
	body: string;
}

interface AgentProfile {
	systemPrompt: string;
	skills: SkillRef[];
	mcpServers: Record<string, McpServerConfig>;
}

type McpServerConfig =
	| { type?: "stdio"; command: string; args?: string[]; env?: Record<string, string> }
	| { type: "http"; url: string; headers?: Record<string, string> };

interface Companion {
	profile: AgentProfile;
}

interface Agent {
	id: AgentId;
	name: string;
	profile: AgentProfile;
	memory: MemoryNote[];
}

interface MemoryNote {
	id: MemoryNoteId;
	name: string;
	body: string;
	updatedAt: string;
}

type End = "done" | "failed";

interface Step {
	id: StepId;
	agent: AgentId;
}

interface Transition {
	from: StepId;
	outcome: Outcome;
	to: StepId | End;
}

interface Workflow {
	id: WorkflowId;
	name: string;
	entry: StepId;
	steps: Record<StepId, Step>;
	transitions: Transition[];
}

interface Playbook {
	id: PlaybookId;
	name: string;
	fits: string;
	workflow: WorkflowId;
	briefs: Record<StepId, string>;
}

type TaskStatus = "backlog" | "ready" | "in_progress" | "in_review" | "done";
type IssueState = "open" | "closed" | "missing";

interface Task {
	id: TaskId;
	projectId: ProjectId;
	issue: {
		repo: { owner: string; name: string };
		number: number;
		url: string;
		state: IssueState;
	};
	title: string;
	body: string;
	labels: string[];
	assignees: string[];
	agent?: { id: AgentId; name: string };
	synced?: "new" | "updated";
	updatedAt: string;
}

type StatusLabels = Record<TaskStatus, string[]>;

type BoardTask = Task & { status: TaskStatus; statusLabels: string[] };

type TaskField = "title" | "body" | "labels" | "assignees";
type TaskActor = { kind: "person" };

type TaskActivity =
	| { kind: "imported"; id: number; at: string }
	| { kind: "updated"; id: number; at: string; fields: TaskField[] }
	| { kind: "issue_state"; id: number; at: string; state: IssueState }
	| { kind: "assigned"; id: number; at: string; agent: { id: AgentId; name: string }; by: TaskActor }
	| { kind: "unassigned"; id: number; at: string; agent: { id: AgentId; name: string }; by: TaskActor };

interface SyncFailure {
	repo: RepoKey;
	reason: "auth_expired" | "rate_limited" | "repo_unreadable" | "github_unavailable" | "folder_unreadable";
	message: string;
	retryAt?: string;
}

type BoardSync =
	| { kind: "idle" }
	| { kind: "syncing" }
	| { kind: "failed"; at: string; failures: [SyncFailure, ...SyncFailure[]] };

interface Board {
	id: BoardId;
	name: string;
	projectIds: [ProjectId, ...ProjectId[]];
	statusLabels: StatusLabels;
	lastSyncedAt?: string;
	sync: BoardSync;
}

type RunFailure = "workspace_failed" | "agent_failed" | "interrupted" | "cancelled";

type TranscriptPart =
	| { kind: "text"; text: string }
	| { kind: "reasoning"; text: string }
	| { kind: "tool_call"; callId: string; name: string; input: Record<string, unknown> }
	| { kind: "tool_result"; callId: string; output: string; isError: boolean };

interface StoredTranscriptPart {
	id: number;
	part: TranscriptPart;
	at: string;
}

type RunState =
	| { kind: "running" }
	/** The run stopped to ask its owner. */
	| { kind: "waiting"; since: string }
	| { kind: "succeeded"; head: string; at: string }
	| { kind: "failed"; reason: RunFailure; message: string; at: string };

interface Run {
	id: RunId;
	projectId: ProjectId;
	repo: RepoRef;
	agent: Pick<Agent, "id" | "name">;
	brief: string;
	branch: string;
	worktree: string;
	state: RunState;
	startedAt: string;
}

type PermissionSubject = "companion" | AgentId;
type Level = "allow" | "ask" | "deny";
type ActionKind =
	| "read"
	| "edit"
	| "command"
	| "commit"
	| "network"
	| "other"
	| `mcp:${string}`;

/** What one tool call does. `target` is what a rule's pattern is matched against. */
interface AgentAction {
	kind: ActionKind;
	target: string;
	tool?: string;
}

type RuleScope =
	| { kind: "all" }
	| { kind: "project"; projectId: ProjectId }
	| { kind: "chat"; chatId: ChatId }
	| { kind: "run"; runId: RunId };

interface PermissionRule {
	id: PermissionRuleId;
	subject: PermissionSubject;
	effect: "allow" | "deny";
	kind: ActionKind;
	pattern: string;
	scope: RuleScope;
	createdAt: string;
	requestId?: PermissionRequestId;
}

type RequestOwner =
	| { kind: "chat"; chatId: ChatId }
	| { kind: "run"; runId: RunId };

type DecidedBy =
	| { type: "person"; note?: string }
	| { type: "rule"; ruleId: PermissionRuleId; pattern: string; effect: "allow" | "deny"; late?: boolean }
	| { type: "level"; kind: ActionKind; level: Level; tool?: string; late?: boolean }
	| { type: "limit"; reason: string }
	| { type: "nobody"; reason: string };

/** `allowed.run` follows the action itself. `unknown`: the server stopped while it ran. */
type RequestState =
	| { kind: "waiting" }
	| { kind: "allowed"; by: DecidedBy; at: string; run: "pending" | "started" | "finished" | "unknown" | "unused" }
	| { kind: "denied"; by: DecidedBy; at: string; delivered: boolean }
	| { kind: "withdrawn"; reason: string; at: string };

interface PermissionRequest {
	id: PermissionRequestId;
	subject: PermissionSubject;
	agentName: string;
	owner: RequestOwner;
	ownerLabel: string;
	projectId?: ProjectId;
	callId: string;
	tool: string;
	input: Record<string, unknown>;
	action: AgentAction;
	risky: boolean;
	ruleId?: PermissionRuleId;
	state: RequestState;
	createdAt: string;
}

type Answer =
	| { decision: "allow"; rule?: { pattern: string; scope: RuleScope } }
	| { decision: "deny"; note?: string }
	| { decision: "stop" };

interface PermissionDecision {
	id: number;
	at: string;
	subject: PermissionSubject;
	agentName: string;
	owner: RequestOwner;
	ownerLabel: string;
	callId: string;
	tool: string;
	action: AgentAction;
	outcome: "allowed" | "denied" | "cancelled";
	by: DecidedBy;
	requestId?: PermissionRequestId;
	waitedMs?: number;
}

/** The folders one run or one chat turn may touch. A runtime adapter enforces it. */
interface FolderAccess {
	write: string[];
	read: string[];
	/** Git's own storage for the run's branch. Only the agent's commands reach it. */
	commands: { read: string[]; write: string[] };
}

type ChatAgent =
	| { kind: "companion" }
	| { kind: "agent"; agentId: AgentId; name: string };

type ChatStatus = "idle" | "running" | "waiting" | "failed";
type ChatMessageStatus = "streaming" | "done" | "error" | "stopped";

interface Chat {
	id: ChatId;
	title: string;
	agent: ChatAgent;
	projectId?: ProjectId;
	repo?: RepoRef;
	claudeSessionId?: string;
	status: ChatStatus;
	error?: string;
	createdAt: string;
	updatedAt: string;
}

interface ChatMessage {
	id: ChatMessageId;
	chatId: ChatId;
	role: "user" | "assistant";
	parts: TranscriptPart[];
	status: ChatMessageStatus;
	createdAt: string;
}

interface Handoff {
	from: StepId;
	outcome: Outcome;
	to: StepId | End;
	at: string;
	artifacts: ArtifactId[];
}
```

A run copies its repo and its agent's name when it starts, so it reads the same after the agent is renamed or deleted. Its branch is `honeypot/run-<id>`. `head` is the branch's tip after Honeypot's commit. `workspace_failed` means Honeypot could not clone, add the worktree, or commit. `agent_failed` means the agent ended with an error. `interrupted` means the server stopped during the run. `cancelled` means a caller stopped the run before it finished. Deleting an agent cancels its waiting runs, because a run cannot carry on without its agent, and a working run of a deleted agent ends `cancelled` at its next request. When workflows arrive, a run gains `taskId`, `playbookId`, `workflowId`, the current `step`, and its `handoffs`.

A chat stores its agent snapshot, optional project and repo, and `claudeSessionId` once the runtime reports one. Follow-up turns pass that session id back to the runtime to continue the same conversation. Each assistant message accumulates `TranscriptPart` entries as the runtime streams them.

A task belongs to one project and one issue, so two projects that share a repo each have their own task for an issue. `assignees` holds the issue's GitHub logins, and `agent` is the Honeypot agent a person assigned the task to. The two are separate, and `agent` is never written to GitHub. `synced` says what the last sync of the task's repo did to it. `updatedAt` is when the issue last changed on GitHub. An issue state of `missing` means GitHub no longer shows the issue: it was deleted or transferred, or the token cannot read it. A `BoardTask` is a task as one board shows it: `status` is its column there, and `statusLabels` holds the task's labels that put it there. An `assigned` or `unassigned` entry keeps the agent's name as it was, so it reads the same after the agent is renamed or deleted. `TaskActor` has one kind, because Honeypot has no accounts and only a person assigns. A board's `lastSyncedAt` is the last sync that read every repo. A `failed` sync names each repo it could not read, and the other repos did sync. A failure's `repo` is a GitHub repo's key, or for `folder_unreadable` the path of a local repo whose origin could not be read. When workflows arrive, a task gains `playbook`.

A local repo's `path` is the top level of its Git repo with symlinks resolved, so a subfolder names its repo's top level. Its `name` is the folder's name, and its `defaultBranch` is the branch checked out when it was added. A repo's key is `owner/name` or the path. The API names a repo by its key, and GitHub keys compare ignoring case while local keys compare exactly. A repo source is parsed from one string: `https://github.com/owner/name`, `git@github.com:owner/name.git`, and `owner/name` name a GitHub repo, and a string that starts with `/` or `~` names a folder, with `~` as the server's home folder. A local repo's `origin` is set on a project's repo and on a repo inspection, and never on the repo a run or a chat copies. It is unset for a repo stored before Honeypot read origins, until the next issue sync. A `github` origin's `repo` is `owner/name` as the remote spells it. The remote may be `https://host/owner/name`, `ssh://git@host/owner/name`, or `git@host:owner/name`, each with or without `.git`, where the host is the one in `GITHUB_SERVER_URL`. An `elsewhere` origin is a remote on another host or one that names no repo. It keeps the host and nothing else of the URL, so a user name or a token in a remote URL is never stored or shown. A repo inspection's `uncommitted` counts the lines `git status --porcelain` prints in the folder, untracked files included.

A `SkillRef` is the name of a folder directly under the skills library. `mcpServers` has the shape of the `mcpServers` map in a Claude Code `.mcp.json` file. Each key is a server name, and a stdio entry may leave out its `type`.

## Rules the model enforces

- A project has at least one repo, and each repo at most once by its key.
- A local repo is a folder in a Git repo with at least one commit and a branch checked out. Honeypot refuses any other folder when it is added.
- A profile lists a skill at most once, and only a skill whose folder in the skills library holds a `SKILL.md`.
- Agent names are unique ignoring case. Within one agent, memory note names are unique ignoring case.
- A workflow's entry step and every transition endpoint exist in `steps`.
- Every step has at least one outgoing transition, and every step is reachable from the entry step.
- A workflow has at most one transition for each pair of step and outcome.
- A playbook has a brief for every step in its workflow.
- A run is at one step at a time. A run moves only along a transition that its workflow defines.
- Each run works in its own git worktree and branch. Two runs never share a checkout.
- A run starts `running` and ends `succeeded` or `failed` once. An ended run never changes.
- A run that is `running` when the server stops ends `failed` with the reason `interrupted` when the server starts again. A run that is `waiting` stays `waiting`.
- When the agent finishes, Honeypot commits whatever it left uncommitted, as one commit on the run's branch. A failed run commits nothing, and its worktree keeps the changes.
- A run never pushes, and it never changes the repo's default branch.
- A run on a local repo fetches the folder's default branch into Honeypot's own clone, so it starts from the last commit and never sees uncommitted changes. Honeypot never writes to the folder.
- A chat runs at most one turn at a time. Sending a message while the chat is `running` or `waiting` fails with a conflict error.
- A chat that names a `repo` also names its `projectId`, and that repo belongs to the project.
- A chat on a local repo reads the folder and runs `git status`, `git diff`, and `git log` on it. It never writes to the folder.
- An agent in a chat writes only the chat's own working folder. It reads that folder and its project's local repo folder.
- An agent in a run reads and writes only the run's worktree. Its git commands also write what a commit on the run's branch needs in Honeypot's clone of the repo.
- No agent reads or writes another project's folder, another chat's or run's folder, Honeypot's database, or the rest of the home folder. This holds for its file tools, its commands and their child processes, symlinks, and `..` paths.
- An agent's commands run only in the operating system's sandbox. When the sandbox cannot start, the run or the chat fails and says why.
- Honeypot's commit of a run uses Honeypot's own clone and config, whatever the agent left in the worktree.
- A chat that is `running` when the server stops becomes `failed` when the server starts again, and its streaming message becomes `stopped`. A chat that is `waiting` stays `waiting`.
- Every tool call of an agent passes the permission check before it runs. When the check fails, the call does not run.
- The check reads, in order: the fixed limits, a deny rule, a kind or tool set to Deny, an allow rule, then the kind's level. The first that matches decides.
- The network level is Deny for every subject and cannot be changed. No level, rule, or approval widens an agent's folders or its sandbox.
- A command with several parts runs without asking only when every part is allowed, and is denied when any part is.
- A request waits until a person answers it or its chat or run stops. Waiting never becomes Allow, and no request times out.
- The first answer to a request wins. A later answer fails with a conflict error.
- An action never runs before it is allowed, and never twice because the server restarted. A one-time approval covers one call with the same tool and the same input, once.
- When the server stops while an allowed action runs, its run or chat fails and says that nobody knows whether the action finished. Honeypot does not run it again.
- A new rule answers its subject's waiting requests that it covers. A level moved to Deny denies the ones it covers, and a level moved to Allow leaves them waiting.
- A risky action offers no rule to save.
- Deleting an agent drops its levels and rules. Its requests and decisions stay.
- Honeypot reads a local repo's origin when the repo is added and at the start of every issue sync of a board that links its project. The read asks Git for the folder's remotes. It runs no hook, contacts no remote, and writes nothing to the folder.
- A board links at least one project, and each project at most once. A project may be on a board when none of its repos names a GitHub repo, and nothing syncs from it. The board says why for each local repo.
- A board shows every task of its projects whose GitHub repo the project still has, as a GitHub repo or as the origin of a local repo. When a local repo's origin changes, the tasks of the old GitHub repo leave the board and stay stored, so they return with their assignments when the origin names that repo again. Deleting a board deletes no task.
- A project that has one GitHub repo twice, as a GitHub repo and as the origin of a local repo, has one task for each issue.
- Nothing in Honeypot sets a task's status. A board works it out from the issue and the board's status labels: a closed issue is in `done` whatever its labels, and any other issue is in the furthest status that one of its labels names, or in `backlog` when none does.
- A label names one status on a board, and a status can have several labels. Label names compare ignoring case, as on GitHub. Honeypot never creates or changes a label on GitHub.
- Status labels belong to the board. Two boards can show one task in different columns, and saving a board's status labels moves its tasks at once, with no sync.
- An issue sync starts only when someone asks for it. It reads the open issues of every GitHub repo of the board's projects, without pull requests, and it never writes to GitHub. A local repo counts as the GitHub repo that its origin names.
- A sync that finds no GitHub repo to read fails with a conflict error and changes no task. A local repo whose folder cannot be read fails the sync with `folder_unreadable` and keeps the origin it had, so its tasks still sync.
- An issue sync creates a task for an issue it has not seen. For a task it knows, it copies the title, body, labels, assignees, and state. It is the only thing that creates a task or changes those fields.
- A task never leaves a board because of GitHub. A closed issue keeps its task. An issue that GitHub no longer shows keeps its task, with the labels it last had.
- A sync with no change on GitHub changes no task, except that it clears `synced`.
- One repo that fails to sync keeps its tasks as they were and does not stop the other repos.
- A person assigns a task to one agent, changes the assignment, or clears it. The assignment belongs to the task, so every board shows the same one. Assigning records who did it and when, and starts no run.
- No sync changes an assignment, also when the issue closes or is gone. Deleting the agent keeps the task and leaves it unassigned.
- An agent in a chat or a run reaches only the tasks of that chat's or run's project. It can list them and read one, with the column on each board that links the project, and it can list the tasks assigned to it. It cannot change a task.
