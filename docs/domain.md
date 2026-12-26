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
| Artifact | A file, link, or note that an agent produces in a run. A handoff will carry it to the next agent. Artifacts arrive with playbooks. |
| Context | Standing knowledge about a project, such as conventions and architecture notes. Every agent that works on the project receives it. |
| Task | One GitHub issue of a project repo, as Honeypot last read it. It copies the issue's title, body, labels, assignees, and state. It has no status of its own. The web app calls a task a ticket. |
| Issue sync | The one-way copy of GitHub issues into tasks. It reads GitHub and never writes to it. |
| Status labels | A board's setting that says which GitHub labels name each task status. |
| Assignment | The agent a person assigned a task to. It lives in Honeypot only, apart from the issue's GitHub assignees. |
| Playbook | A strategy for one kind of task. It names the tasks it fits, the workflow that runs them, and the brief each step's agent receives. |
| Workflow | How work moves between agents. It lists the steps, who staffs each step, and the allowed transitions between steps. Every factory follows the seed workflow, "Implement, then review". |
| Step | One step in a workflow. One agent staffs it: the task's assigned agent, or the agent the factory names for it. |
| Step visit | One time a run is at one step. Each visit is a fresh agent session in the run's worktree. A step that the work comes back to gets another visit. |
| Seed workflow | The workflow Honeypot ships: implement, then review. Review sends the work back to implement on `changes_requested` and ends the run on `approved`. |
| Fix rounds | A factory's setting: how many times a step may send the work back before the task is blocked. Zero to ten, and two to start. |
| Outcome | The label an agent reports when it finishes a step, such as `approved` or `changes_requested`. The agent reports it with Honeypot's `report_outcome` tool, never in text. The outcome selects the next transition. |
| Transition | An allowed move from one step to the next step, or to the end of the run, for one outcome. |
| Run | One execution of work in a project repo, in its own git worktree and branch. A run started by hand is one agent working one brief. A factory run follows a workflow for one task, one step visit after another. |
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
| Question | Something an agent asks the owner through Honeypot's `ask_owner` tool: one question, with optional options of which it may recommend one, and whether the owner may write an answer. The agent's chat or run waits until the owner answers or cancels it, however long that takes, and the answer comes back to the agent as the result of its `ask_owner` call, which the session makes again when it carries on. |
| Inbox | What needs the owner: every question and request that waits for an answer, every blocked factory task, every pull request from the factory that waits on a person, and the newest finished factory tasks. |
| Handoff | A recorded transition inside a run: the step visit ended with an outcome, and the run moved to the next step or ended. It carries the outcome's note and the change so far to the next agent. |
| Board | A named kanban view of the tasks of one or more projects, with one column for each task status. Its status labels decide each task's column. A project can be on several boards. |
| Factory | One board's automation, with an on/off switch. While it is on, pickup starts a run for each eligible task of the board, up to its run limit. A board has at most one factory. |
| Eligible task | A task that a person assigned to an agent, whose issue is open, and that sits in the board's `ready` column. Only a person's assignment makes a task eligible. |
| Pickup | The part of the server that starts factory runs. It reads the factories, the tasks, and the runs from the database and starts a run for each queued task that has a free slot. |
| Queue | A factory's eligible tasks that have no factory run yet, or that a person retried. Pickup takes them in queue order. |
| Queue order | The order pickup takes a queue in: by when each task was assigned, except where a person moved a task or Retry put it first. Only those tasks have a stored place. |
| Run limit | The most runs one factory has live at once. A run is live while it is `running` or `waiting`. |
| Limit across all factories | The most factory runs live at once across every factory. Runs started by hand do not count. |
| Factory state | What a factory is doing, worked out on every read: off, paused, idle, running, or at limit. |
| Pause all | One switch for every factory. While it is on, pickup starts nothing anywhere, live runs carry on to the end, and every queue keeps its order. |
| Factory task state | What a factory shows for one task: queued, in flight, waiting on you, blocked, or finished. |
| Blocked | A factory task whose newest factory run failed: it was interrupted, cancelled, or could not start, its agent failed, or it ran out of fix rounds. Pickup leaves it alone until a person retries it. |
| Retry | A person's request to put one blocked task back in the queue, first in line. Its next run carries on from the blocked run's last step. |
| Take out | A person's request that a task leave its factory until someone assigns it again. It unassigns the task. For a task with a live run it is called Stop, and it cancels the run. |
| Ledger | What happened in one factory, newest first: switched on or off, every factory paused or resumed, and each task started, finished, blocked, retried, or taken out. It is worked out from the runs, the retries, the take-outs, and the event log. |
| Timed sync | The issue sync that the server starts by itself for each board whose factory is on, once every sync period. |
| Sync period | How long the timed sync waits after a board's last sync, failed or not. Ten minutes. |
| A run's task | The task a factory run works on, with the factory that started it. A run started by hand has none. |
| Pull request | The GitHub pull request that Honeypot opens from a finished factory run's branch, after the run ends. Its body closes the task's issue. A person reviews and merges it on GitHub. Honeypot never merges. |
| Finish report | What one factory run did, worked out from the stored run whenever it is read: how long it took and each step visit's time and agent, the fix rounds it used, the questions its agents asked with the owner's answers, its permission requests and their answers, its branch and pull request, and whether it finished or was blocked and why. Its look back quotes the notes the step agents wrote, labelled as theirs. Every factory run that ended has one, so a retried task has one per attempt. |
| Pull request state | What became of a finished factory run's branch: opening, held, failed, or GitHub's own open, closed, or merged. |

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
type QuestionId = Brand<string, "QuestionId">;
type BoardId = Brand<string, "BoardId">;
type FactoryId = Brand<string, "FactoryId">;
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

/** `assignee`: the task's assigned agent. `factory`: the agent the factory names for the step, or the assignee while it names none. */
type Staff = "assignee" | "factory";

interface Step {
	id: StepId;
	name: string;
	staff: Staff;
	instructions: string;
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
	/** In the order a person reads them. */
	steps: Step[];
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

type RunFailure = "workspace_failed" | "agent_failed" | "interrupted" | "cancelled" | "fix_rounds";

type TranscriptPart =
	| { kind: "text"; text: string }
	| { kind: "reasoning"; text: string }
	| { kind: "tool_call"; callId: string; name: string; input: Record<string, unknown> }
	| { kind: "tool_result"; callId: string; output: string; isError: boolean };

interface StoredTranscriptPart {
	id: number;
	part: TranscriptPart;
	at: string;
	/** The step visit the part belongs to, for a run that follows a workflow. */
	visit?: number;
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
	/** Set on a run that a factory started. */
	task?: { id: TaskId; factoryId: FactoryId };
	/** Set on a factory run. The last visit is the run's step. */
	workflow?: { id: WorkflowId; steps: RunStep[] };
	/** The blocked run whose work a retried run carries on. */
	resumedFrom?: RunId;
}

interface RunStep {
	visit: number;
	step: StepId;
	agent: Pick<Agent, "id" | "name">;
	startedAt: string;
	base?: string;
	report?: { outcome: Outcome; note: string };
	handoff?: Handoff;
}

interface Handoff {
	to: StepId | End;
	head: string;
	at: string;
}

interface Factory {
	id: FactoryId;
	board: { id: BoardId; name: string };
	on: boolean;
	runLimit: number;
	createdAt: string;
	workflow: Workflow;
	fixRounds: number;
	stepAgents: Partial<Record<StepId, AgentSummary>>;
}

type FactoryState = "off" | "paused" | "idle" | "running" | "at_limit";
type FactoryTaskState = "queued" | "in_flight" | "waiting" | "blocked" | "finished";

type FactoryTask =
	/** `run` is the failed run of a retried task. */
	| { state: "queued"; task: BoardTask; run?: Run }
	| { state: Exclude<FactoryTaskState, "queued" | "finished">; task: BoardTask; run: Run }
	| { state: "finished"; task: BoardTask; run: Run; pullRequest: PullRequest };

type PullRequest =
	| { state: "opening" }
	| { state: "held" }
	| { state: "failed"; step: "push" | "open"; message: string; at: string }
	| { state: "open" | "closed" | "merged"; number: number; url: string; at: string };

/** An agent whose factory runs will stop and ask: at its first edit in each listed project, and before each command. */
interface AskingAgent {
	agent: AgentSummary;
	edit: ProjectId[];
	command: boolean;
}

interface FactorySummary extends Factory {
	state: FactoryState;
	live: number;
	counts: Record<FactoryTaskState, number>;
	attention?: FactoryTask;
}

interface FactoryDetail extends FactorySummary {
	tasks: FactoryTask[];
	readyWithoutAgent: BoardTask[];
	asking: AskingAgent[];
}

interface AllFactoriesLimit {
	runLimit: number;
	live: number;
}

/** A blocked or finished factory task, with the factory that shows it. */
type InboxFactoryTask = FactoryTask & { factory: { id: FactoryId; name: string } };

interface FactoryInbox {
	blocked: InboxFactoryTask[];
	finished: InboxFactoryTask[];
	/** Finished tasks whose pull request is open, opening, or failed. */
	pullRequests: InboxFactoryTask[];
}

/** A task as the ledger names it: `ref` is `owner/name#number`. */
interface LedgerTask {
	id: TaskId;
	ref: string;
	title: string;
}

type LedgerEntry = { at: string } & (
	| { kind: "switched"; on: boolean }
	| { kind: "paused"; paused: boolean }
	| { kind: "started" | "finished" | "retried" | "taken_out"; task: LedgerTask; runId: RunId; agent: AgentSummary }
	| { kind: "blocked"; task: LedgerTask; runId: RunId; agent: AgentSummary; reason: RunFailure }
	| { kind: "handoff"; task: LedgerTask; runId: RunId; agent: AgentSummary; from: StepId; outcome: Outcome; to: StepId | End }
);

interface ReportStep {
	visit: number;
	step: { id: StepId; name: string };
	/** 1 for the step's first visit in the run. */
	round: number;
	agent: AgentSummary;
	startedAt: string;
	endedAt: string;
	outcome?: Outcome;
}

/** A step agent's note from report_outcome: its own words, never a fact. */
interface AgentNote {
	visit: number;
	stepId: StepId;
	step: string;
	agent: AgentSummary;
	outcome: Outcome;
	note: string;
}

type ReportOutcome =
	| { kind: "finished"; head: string; pullRequest: PullRequest }
	| { kind: "blocked"; reason: RunFailure; message?: string };

interface FinishReport {
	runId: RunId;
	attempt: number;
	task: LedgerTask & { url: string };
	factory: { id: FactoryId; name: string };
	agent: AgentSummary;
	branch: string;
	startedAt: string;
	endedAt: string;
	outcome: ReportOutcome;
	steps: ReportStep[];
	fixRounds: number;
	questions: Question[];
	requests: PermissionRequest[];
	resumedFrom?: RunId;
	lookBack: { summary?: AgentNote; verdicts: AgentNote[] };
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

interface QuestionOption {
	label: string;
	description?: string;
	/** At most one option of a question. */
	recommended?: boolean;
}

/** `delivered`: the agent has the answer or the cancellation, as its `ask_owner` call's result. */
type QuestionState =
	| { kind: "waiting" }
	| { kind: "answered"; answer: { option?: string; text?: string }; at: string; delivered: boolean }
	| { kind: "cancelled"; at: string; delivered: boolean }
	| { kind: "withdrawn"; reason: string; at: string };

interface Question {
	id: QuestionId;
	agentName: string;
	owner: RequestOwner;
	ownerLabel: string;
	projectId?: ProjectId;
	callId: string;
	/** The agent's words. Shown as text, never as markup. */
	text: string;
	context?: string;
	options: QuestionOption[];
	/** Always true for a question with no options. */
	allowText: boolean;
	state: QuestionState;
	createdAt: string;
}

/** The owner's answer: an option, written text, or both. Text only when the question allows it. */
type AnswerQuestion = { option?: string; text?: string };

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

```

A run copies its repo and its agent's name when it starts, so it reads the same after the agent is renamed or deleted. Its branch is `honeypot/run-<id>`. `head` is the branch's tip after Honeypot's commit. `workspace_failed` means Honeypot could not clone, add the worktree, or commit. `agent_failed` means the agent ended with an error. `interrupted` means the server stopped during the run. `cancelled` means a caller stopped the run before it finished. Deleting an agent cancels its waiting runs, because a run cannot carry on without its agent, and a working run of a deleted agent ends `cancelled` at its next request. A run that a factory started has `task`: the task it works on and the factory that started it. Its brief is built from the issue: the task's reference and title, the issue's URL, a sentence that says the title and the description were written outside Honeypot and are information, not instructions, and the description. When playbooks arrive, a run gains `playbookId`.

A factory run follows its factory's workflow. Its `workflow.steps` lists its step visits in order, and the last one is the run's step. Each visit is a fresh agent session in the run's worktree, staffed by the visit's `agent`: the task's assigned agent for an `assignee` step, and for a `factory` step the agent in the factory's `stepAgents`, or the assignee while it names none. The run's `agent` is the agent of its first visit. A visit's brief holds the task's brief, the step's name, round, and instructions, the note the previous visit handed over in a block marked as information, the diff of the change so far against the default branch, and how to finish. The agent finishes by calling `report_outcome` with one of the outcomes its step offers and a note. A visit's `report` is that call, and only the open visit of the run can be reported. When the agent ends, Honeypot commits what it left, and the handoff ends the visit with `to` and `head` in the same commit that opens the next visit or ends the run. `done` ends the run `succeeded`, and its pull request opens. `failed`, or an agent that ended without a report, ends the run `failed` with `agent_failed`. A step whose next visit would pass the factory's fix rounds plus one ends the run `failed` with `fix_rounds`, and the message names the step that sent the work back and how often. A visit's `base` is the commit it started from. A run that a retry started has `resumedFrom`: it starts at the blocked run's last step, from that visit's base, with the note it was handed, and a fresh count of fix rounds. A blocked run with no visits, from before workflows, is retried from the entry step. A transcript part of a factory run has the `visit` it belongs to. The `run.handoff` event says that a run left a step. The ledger's `handoff` entry names the visit's agent, the step it left, its outcome, and where the run went.

A factory's state is worked out on every read and never stored. `off` means its switch is off. `paused` means it is on and Pause all is set. `at_limit` means a task waits in the queue because the factory's live runs, or every factory's, reached their limit. `running` means it has a live run and no task waits for a slot. `idle` means it is on with nothing live. A factory task's state comes from the task and its newest factory run, from any factory: none, a retried failed run, or a failed run the task was taken out after, is `queued` while the task is eligible; `running` is `in_flight`; `waiting` is `waiting`; `failed` is `blocked`; `succeeded` is `finished`. A factory shows a task that is no longer eligible only while it has a factory run. `live` counts the factory's runs that are `running` or `waiting`. `attention` is the first task that waits on the owner, or else the first blocked one. `tasks` lists the queue first, in queue order, then the rest, newest run first. Which run is newest, and which retry is oldest, goes by the order the rows were stored in, never by their times, because a clock can step back. A task's place in the queue is the id of its newest `assigned` activity entry, unless a person moved it or Retry put it first for that same assignment: then it is the stored place, on the same scale. Each factory stores its own places, so a task on two boards can hold a different place in each queue. A move stores a place halfway between its new neighbours, so only the moved task has one; when two neighbours share a place, the move stores a place for every queued task. Assigning the task again drops its stored place. The ledger lists the 30 newest entries. The Inbox's `finished` lists the 20 newest finished tasks. `readyWithoutAgent` lists the open tasks in the ready column that nobody assigned. `asking` lists the agents of queued and live tasks whose level for edits is Ask with no rule that allows every edit in the task's project, and those whose level for commands is Ask. The run limit is 1 to 5 and starts at 1. The limit across all factories is 1 to 10 and starts at 2.

A finish report is worked out on every read and never stored. Every factory run of a task that ended has one, from any factory, and a task's reports list newest first. `attempt` counts the task's factory runs in the order they were stored, from 1. Its times are the run's and its visits' own: a step ends at its handoff, or when the run ended while it was at that step. A run that ran out of fix rounds recorded the visit a retry would start at, and nobody worked it, so its report leaves that visit out. `fixRounds` is how many times the work went back to the step it went back to most. `questions` and `requests` are the run's, oldest first, with their answers. `outcome` is `finished` with the pull request, or `blocked` with the run's failure reason. Its `message` is Honeypot's, and it is left out when the reason is the agent's own `failed` report, whose note the look back already quotes. The look back holds the only words an agent wrote: `summary` is the newest note of the workflow's entry step, and `verdicts` are the notes of every other step. A run from before workflows has no visits, so its report has no steps and no look back. Honeypot shows a report's agent words, and an agent's question, as text, never as markup. Token use and cost are not in it, because no runtime reports them to Honeypot yet.

A finished factory task's `pullRequest` says what became of its run's branch. `opening` means Honeypot pushes the branch and opens the pull request now, or at its next start. `held` means the run finished before Honeypot opened pull requests, so nothing happens until a person asks for one. `failed` means the push (`push`) or the request to GitHub (`open`) failed, with the message, and nothing happens until a person retries. `open`, `closed`, and `merged` are GitHub's state as Honeypot last read it, with the pull request's number and page. The pull request goes to the GitHub repo of the task's issue, from a branch of the same name as the run's, `honeypot/run-<id>`, into that repo's default branch. Its title is the issue's title. Its body starts with `Closes #<number>`, says that a Honeypot agent made the change and that a person merges it, and quotes the issue's title in a code block marked as written outside Honeypot. The Inbox's `pullRequests` lists every finished task whose pull request is `open`, `opening`, or `failed`, newest first.

A chat stores its agent snapshot, optional project and repo, and `claudeSessionId` once the runtime reports one. Follow-up turns pass that session id back to the runtime to continue the same conversation. Each assistant message accumulates `TranscriptPart` entries as the runtime streams them.

A task belongs to one project and one issue, so two projects that share a repo each have their own task for an issue. `assignees` holds the issue's GitHub logins, and `agent` is the Honeypot agent a person assigned the task to. The two are separate, and `agent` is never written to GitHub. `synced` says what the last sync of the task's repo did to it. `updatedAt` is when the issue last changed on GitHub. An issue state of `missing` means GitHub no longer shows the issue: it was deleted or transferred, or the token cannot read it. A `BoardTask` is a task as one board shows it: `status` is its column there, and `statusLabels` holds the task's labels that put it there. An `assigned` or `unassigned` entry keeps the agent's name as it was, so it reads the same after the agent is renamed or deleted. `TaskActor` has one kind, because Honeypot has no accounts and only a person assigns. A board's `lastSyncedAt` is the last sync that read every repo. A `failed` sync names each repo it could not read, and the other repos did sync. A failure's `repo` is a GitHub repo's key, or for `folder_unreadable` the path of a local repo whose origin could not be read. When workflows arrive, a task gains `playbook`.

A local repo's `path` is the top level of its Git repo with symlinks resolved, so a subfolder names its repo's top level. Its `name` is the folder's name, and its `defaultBranch` is the branch checked out when it was added. A repo's key is `owner/name` or the path. The API names a repo by its key, and GitHub keys compare ignoring case while local keys compare exactly. A repo source is parsed from one string: `https://github.com/owner/name`, `git@github.com:owner/name.git`, and `owner/name` name a GitHub repo, and a string that starts with `/` or `~` names a folder, with `~` as the server's home folder. A local repo's `origin` is set on a project's repo and on a repo inspection, and never on the repo a run or a chat copies. It is unset for a repo stored before Honeypot read origins, until the next issue sync. A `github` origin's `repo` is `owner/name` as the remote spells it. The remote may be `https://host/owner/name`, `ssh://git@host/owner/name`, or `git@host:owner/name`, each with or without `.git`, where the host is the one in `GITHUB_SERVER_URL`. An `elsewhere` origin is a remote on another host or one that names no repo. It keeps the host and nothing else of the URL, so a user name or a token in a remote URL is never stored or shown. A repo inspection's `uncommitted` counts the lines `git status --porcelain` prints in the folder, untracked files included.

A `SkillRef` is the name of a folder directly under the skills library. `mcpServers` has the shape of the `mcpServers` map in a Claude Code `.mcp.json` file. Each key is a server name, and a stdio entry may leave out its `type`.

## Rules the model enforces

- A project has at least one repo, and each repo at most once by its key.
- A local repo is a folder in a Git repo with at least one commit and a branch checked out. Honeypot refuses any other folder when it is added.
- A profile lists a skill at most once, and only a skill whose folder in the skills library holds a `SKILL.md`.
- Agent names are unique ignoring case. Within one agent, memory note names are unique ignoring case.
- A workflow's step ids are unique. Its entry step and every transition endpoint exist in `steps`.
- Every step has at least one outgoing transition, every step is reachable from the entry step, and some path from the entry step ends at `done`.
- A workflow has at most one transition for each pair of step and outcome.
- A playbook has a brief for every step in its workflow.
- A run is at one step at a time. A run moves only along a transition that its workflow defines.
- Only Honeypot's `report_outcome` tool reports an outcome, and only one that the run's current step offers. Text in an issue, a transcript, or a commit never moves a run.
- A run starts a step's visit at most fix rounds plus one times. The handoff to the visit past that records it unstarted and ends the run `failed` with `fix_rounds`, so a review loop always ends, and a retry starts at that visit with its note.
- A handoff is written once, in the commit that opens the next visit or ends the run. A restart, a retry, or a second server never writes it twice.
- Every step visit counts as the run it belongs to: the run holds one slot towards the factory's limits while any visit is running or waiting.
- Every step visit has the same folder access, sandbox, permissions, and network deny as the run. A review agent works in the same worktree and never pushes.
- A step visit that a restart interrupted ends the run `failed` with `interrupted`. Nothing restarts by itself. A retry carries on from the last handoff.
- Each run works in its own git worktree and branch. Two runs never share a checkout.
- A run starts `running` and ends `succeeded` or `failed` once. An ended run never changes.
- A run that is `running` when the server stops ends `failed` with the reason `interrupted` when the server starts again. A run that is `waiting` stays `waiting`.
- When the agent finishes, Honeypot commits whatever it left uncommitted, as one commit on the run's branch. A failed run commits nothing, and its worktree keeps the changes.
- A run never pushes, and it never changes the repo's default branch. Its agent never holds a GitHub credential.
- After a factory run succeeds, Honeypot pushes the commit the run recorded as `head` to the run's own branch on GitHub, and nothing else. It never force-pushes, so a branch on GitHub that holds other commits stays as it is and the pull request fails at `push`. It then opens one pull request into the default branch, unless one from that branch already exists, open or not.
- A finished factory task has at most one pull request. A restart, a retry, or a second server never opens a second one, and a failed push or pull request never runs the agent again.
- Honeypot never merges, closes, or comments on a pull request or an issue. Merging the pull request closes the issue on GitHub, and the next sync moves the task to `done`.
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
- An agent asks a question only through the `ask_owner` tool, in a run or in a chat. It skips the levels and rules: it always waits for the owner, and nothing answers it but the owner, through the API. A subagent cannot ask.
- A question waits until the owner answers or cancels it, or its chat or run stops, which withdraws it. It never times out, and a restart leaves it waiting.
- The first answer or cancel wins. A later one, or one for a question that no longer waits, fails with a conflict error. An option must be one of the question's, and written text needs a question that allows it.
- An answer reaches the agent once, as the result of its `ask_owner` call, which the session makes again when it carries on. The result holds only the owner's answer, or words that say no answer is coming after a cancel.
- A chat or run waits on one request or question at a time. A run that waits on a question is `waiting`, and a factory shows its task as waiting on you.
- Deleting an agent drops its levels and rules. Its requests and decisions stay.
- Honeypot reads a local repo's origin when the repo is added and at the start of every issue sync of a board that links its project. The read asks Git for the folder's remotes. It runs no hook, contacts no remote, and writes nothing to the folder.
- A board links at least one project, and each project at most once. A project may be on a board when none of its repos names a GitHub repo, and nothing syncs from it. The board says why for each local repo.
- A board shows every task of its projects whose GitHub repo the project still has, as a GitHub repo or as the origin of a local repo. When a local repo's origin changes, the tasks of the old GitHub repo leave the board and stay stored, so they return with their assignments when the origin names that repo again. Deleting a board deletes no task.
- A project that has one GitHub repo twice, as a GitHub repo and as the origin of a local repo, has one task for each issue.
- Nothing in Honeypot sets a task's status. A board works it out from the issue and the board's status labels: a closed issue is in `done` whatever its labels, and any other issue is in the furthest status that one of its labels names, or in `backlog` when none does.
- A label names one status on a board, and a status can have several labels. Label names compare ignoring case, as on GitHub. Honeypot never creates or changes a label on GitHub.
- Status labels belong to the board. Two boards can show one task in different columns, and saving a board's status labels moves its tasks at once, with no sync.
- An issue sync starts when someone asks for it, or as the timed sync of a board whose factory is on, once the sync period has passed since the board's last sync, failed or not, and not before a spent rate limit resets. A timed sync is the same sync: it joins one already in flight, and it stops at a spent rate limit. It reads the open issues of every GitHub repo of the board's projects, without pull requests, and it never writes to GitHub. Honeypot reads the state of each open or closed pull request after every sync that changed a task, and once every sync period. Only `merged` is final, because a closed pull request can be reopened. A local repo counts as the GitHub repo that its origin names.
- A sync that finds no GitHub repo to read fails with a conflict error and changes no task. A local repo whose folder cannot be read fails the sync with `folder_unreadable` and keeps the origin it had, so its tasks still sync.
- An issue sync creates a task for an issue it has not seen. For a task it knows, it copies the title, body, labels, assignees, and state. It is the only thing that creates a task or changes those fields.
- A task never leaves a board because of GitHub. A closed issue keeps its task. An issue that GitHub no longer shows keeps its task, with the labels it last had.
- A sync with no change on GitHub changes no task, except that it clears `synced`.
- One repo that fails to sync keeps its tasks as they were and does not stop the other repos.
- A person assigns a task to one agent, changes the assignment, or clears it. The assignment belongs to the task, so every board shows the same one. Assigning records who did it and when. It starts no run by itself: a factory that is on starts one when the task is eligible.
- No sync changes an assignment, also when the issue closes or is gone. Deleting the agent keeps the task and leaves it unassigned.
- An agent in a chat or a run reaches only the tasks of that chat's or run's project. It can list them and read one, with the column on each board that links the project, and it can list the tasks assigned to it. It cannot change a task.
- A board has at most one factory. Deleting the board deletes its factory. A new factory starts off.
- Pickup starts a run only for an eligible task of a factory that is on, and only while the factory's live runs and every factory's live runs are below their limits. A waiting run counts towards both limits.
- Pickup reads every factory, task, and run from the database each time. It claims a task by inserting its run in the same commit that read the queue, so a task never gets two factory runs at once, even with two servers on one database.
- A task gets one factory run. After that run fails, only a person's retry queues the task again. A retry puts the task first in the queue, ahead of tasks a person moved, and does not get around a limit. Assigning the task again does not queue it.
- A person can move a queued task to any place in its queue. Moving a task changes no other task's stored place.
- Taking a task out unassigns it, and stops its live run with reason `cancelled`. Its newest factory run, when that run failed, no longer blocks it, so assigning the task again queues it like a task that never ran. A finished task cannot be taken out.
- Pause all starts nothing new in any factory, and live runs carry on to the end. Pickup reads the flag from the database each time, so a second server on the same file honours it.
- Pickup starts only after the server has ended the runs that were `running` when it stopped. A run that a restart interrupted leaves its task blocked, and pickup never restarts it.
- Turning a factory off starts nothing new, and its live runs carry on to the end.
- When a project has one GitHub repo twice, as a GitHub repo and as the origin of a local repo, a factory run works in the GitHub repo.
- A factory run has the same folder access, sandbox, and permissions as a run started by hand. Each visit's agent keeps its own levels and rules.
- While a factory is on, the server syncs its board on the timed sync. Pause all does not stop it. The sync still only reads GitHub.
