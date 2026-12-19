import { z } from "zod";
import { AgentId } from "../agents/model.ts";
import { ProjectId, RepoKey } from "../projects/model.ts";

export const BoardId = z.uuid().brand<"BoardId">();
export type BoardId = z.infer<typeof BoardId>;
export const TaskId = z.uuid().brand<"TaskId">();
export type TaskId = z.infer<typeof TaskId>;

/** A board has one column for each, in this order, from the least to the furthest along. */
export const taskStatuses = [
	"backlog",
	"ready",
	"in_progress",
	"in_review",
	"done",
] as const;
export const TaskStatus = z.enum(taskStatuses);
export type TaskStatus = z.infer<typeof TaskStatus>;

/** `missing` means GitHub no longer shows the issue: it was deleted or transferred, or the token cannot read it. */
export const IssueState = z.enum(["open", "closed", "missing"]);
export type IssueState = z.infer<typeof IssueState>;

/** The issue fields that a sync copies. */
export const TaskField = z.enum(["title", "body", "labels", "assignees"]);
export type TaskField = z.infer<typeof TaskField>;

/** The agent a task is assigned to. */
export const TaskAgent = z.object({ id: AgentId, name: z.string() });
export type TaskAgent = z.infer<typeof TaskAgent>;

/**
 * One GitHub issue of a project repo, as the last issue sync read it.
 * A person changes only `agent`. Everything else comes from the sync.
 * A task has no status of its own: each board works one out, as `BoardTask` says.
 */
export interface Task {
	readonly id: TaskId;
	readonly projectId: ProjectId;
	readonly issue: {
		readonly repo: { readonly owner: string; readonly name: string };
		readonly number: number;
		readonly url: string;
		readonly state: IssueState;
	};
	readonly title: string;
	readonly body: string;
	readonly labels: readonly string[];
	/** GitHub logins, copied from the issue. They are not Honeypot agents. */
	readonly assignees: readonly string[];
	/** The Honeypot agent a person assigned the task to. It is never written to GitHub, and no sync changes it. */
	readonly agent?: TaskAgent;
	/** What the last sync of its repo did to it. Unset when that sync left it as it was. */
	readonly synced?: "new" | "updated";
	/** When the issue last changed on GitHub. */
	readonly updatedAt: string;
}

const activityBase = { id: z.number().int().positive(), at: z.iso.datetime() };

/** Who assigned a task. Honeypot has no accounts, so a person is the only one. */
export const TaskActor = z.object({ kind: z.literal("person") });
export type TaskActor = z.infer<typeof TaskActor>;

/** One thing an issue sync did to a task, or one assignment. `assigned` and `unassigned` keep the agent's name as it was. */
export const TaskActivity = z.discriminatedUnion("kind", [
	z.object({ ...activityBase, kind: z.literal("imported") }),
	z.object({
		...activityBase,
		kind: z.literal("updated"),
		fields: z.array(TaskField),
	}),
	z.object({
		...activityBase,
		kind: z.literal("issue_state"),
		state: IssueState,
	}),
	z.object({
		...activityBase,
		kind: z.literal("assigned"),
		agent: TaskAgent,
		by: TaskActor,
	}),
	z.object({
		...activityBase,
		kind: z.literal("unassigned"),
		agent: TaskAgent,
		by: TaskActor,
	}),
]);
export type TaskActivity = z.infer<typeof TaskActivity>;

/**
 * Why one repo's issues did not sync. `folder_unreadable` names a local repo whose `origin` remote could
 * not be read, so the sync used the GitHub repo that folder named before, when it had one.
 */
export const SyncFailure = z.object({
	repo: RepoKey,
	reason: z.enum([
		"auth_expired",
		"rate_limited",
		"repo_unreadable",
		"github_unavailable",
		"folder_unreadable",
	]),
	message: z.string(),
	retryAt: z.iso.datetime().optional(),
});
export type SyncFailure = z.infer<typeof SyncFailure>;

export type BoardSync =
	| { readonly kind: "idle" }
	| { readonly kind: "syncing" }
	/** The last sync left these repos as they were. The other repos synced. */
	| {
			readonly kind: "failed";
			readonly at: string;
			readonly failures: readonly [SyncFailure, ...SyncFailure[]];
	  };

/** A GitHub label's name. GitHub compares label names ignoring case, and so does Honeypot. */
export const LabelName = z.string().trim().min(1).max(50);

const Labels = z.array(LabelName).max(20);

/**
 * The labels that put an open issue in each status, on one board. A label names one status at most.
 * An open issue with none of them is in `backlog`, and one with several takes the status furthest along.
 */
export const StatusLabels = z
	.strictObject({
		backlog: Labels,
		ready: Labels,
		in_progress: Labels,
		in_review: Labels,
		done: Labels,
	})
	.superRefine((value, ctx) => {
		const seen = new Set<string>();
		for (const status of taskStatuses) {
			value[status].forEach((label, index) => {
				const key = label.toLowerCase();
				if (seen.has(key)) {
					ctx.addIssue({
						code: "custom",
						path: [status, index],
						message: `the label ${label} already names a status on this board`,
					});
				}
				seen.add(key);
			});
		}
	});
export type StatusLabels = z.infer<typeof StatusLabels>;

/** A task as one board shows it. Two boards with different status labels may show one task in different columns. */
export type BoardTask = Task & {
	/** `done` for a closed issue. For any other, the furthest status that one of its labels names, or `backlog`. */
	readonly status: TaskStatus;
	/** The task's labels that name `status` on this board. Empty when no label put it there. */
	readonly statusLabels: readonly string[];
};

export interface Board {
	readonly id: BoardId;
	readonly name: string;
	readonly projectIds: readonly [ProjectId, ...ProjectId[]];
	readonly statusLabels: StatusLabels;
	/** When a sync last read every repo. Unset until the first one does. */
	readonly lastSyncedAt?: string;
	readonly sync: BoardSync;
}

export type BoardSummary = Board & {
	readonly counts: Readonly<Record<TaskStatus, number>>;
};

/** What one sync did to the board's tasks. */
export interface SyncResult {
	readonly board: Board;
	readonly added: number;
	readonly updated: number;
}

export const BoardInput = z.strictObject({
	name: z.string().trim().min(1).max(120),
	projectIds: z
		.array(ProjectId)
		.max(100)
		.refine(
			(ids): ids is [ProjectId, ...ProjectId[]] => ids.length > 0,
			"a board needs at least one project",
		),
	statusLabels: StatusLabels,
});
export type BoardInput = z.infer<typeof BoardInput>;

export const TaskAssignment = z.strictObject({ agentId: AgentId.nullable() });
export type TaskAssignment = z.infer<typeof TaskAssignment>;

/** `acme/api#12`, the name agents and people use for a task. */
export function taskRef(task: Pick<Task, "issue">): string {
	return `${task.issue.repo.owner}/${task.issue.repo.name}#${task.issue.number}`;
}
