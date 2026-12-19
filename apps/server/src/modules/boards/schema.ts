import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AgentId } from "../agents/model.ts";
import { agents } from "../agents/schema.ts";
import type { ProjectId, RepoKey } from "../projects/model.ts";
import { projects } from "../projects/schema.ts";
import type {
	BoardId,
	IssueState,
	StatusLabels,
	SyncFailure,
	TaskId,
} from "./model.ts";

export const boards = sqliteTable("boards", {
	id: text("id").$type<BoardId>().primaryKey(),
	name: text("name").notNull(),
	statusLabels: text("status_labels", { mode: "json" })
		.notNull()
		.$type<StatusLabels>(),
	lastSyncedAt: text("last_synced_at"),
	/** The repos the last sync could not read. Null after a sync that read them all. */
	syncFailure: text("sync_failure", { mode: "json" }).$type<{
		at: string;
		failures: SyncFailure[];
	}>(),
	createdAt: text("created_at").notNull(),
});

export const boardProjects = sqliteTable(
	"board_projects",
	{
		boardId: text("board_id")
			.$type<BoardId>()
			.notNull()
			.references(() => boards.id),
		projectId: text("project_id")
			.$type<ProjectId>()
			.notNull()
			.references(() => projects.id),
	},
	(t) => [primaryKey({ columns: [t.boardId, t.projectId] })],
);

/** No foreign key to project repos, because a task stays while its repo is detached. `updatedAt` is the issue's time on GitHub. */
export const tasks = sqliteTable(
	"tasks",
	{
		id: text("id").$type<TaskId>().primaryKey(),
		projectId: text("project_id")
			.$type<ProjectId>()
			.notNull()
			.references(() => projects.id),
		repoKey: text("repo_key").$type<RepoKey>().notNull(),
		number: integer("number").notNull(),
		issueUrl: text("issue_url").notNull(),
		issueState: text("issue_state").$type<IssueState>().notNull(),
		title: text("title").notNull(),
		body: text("body").notNull(),
		labels: text("labels", { mode: "json" }).notNull().$type<string[]>(),
		assignees: text("assignees", { mode: "json" }).notNull().$type<string[]>(),
		synced: text("synced").$type<"new" | "updated">(),
		/** Deleting the agent clears it, so the task reads as unassigned. */
		agentId: text("agent_id")
			.$type<AgentId>()
			.references(() => agents.id, { onDelete: "set null" }),
		createdAt: text("created_at").notNull(),
		updatedAt: text("updated_at").notNull(),
	},
	(t) => [
		uniqueIndex("tasks_issue").on(
			t.projectId,
			sql`lower(${t.repoKey})`,
			t.number,
		),
		check(
			"task_issue_state",
			sql`issue_state in ('open', 'closed', 'missing')`,
		),
	],
);

export const taskEvents = sqliteTable(
	"task_events",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		taskId: text("task_id")
			.$type<TaskId>()
			.notNull()
			.references(() => tasks.id),
		at: text("at").notNull(),
		kind: text("kind").notNull(),
		data: text("data", { mode: "json" }).notNull().$type<object>(),
	},
	(t) => [index("task_events_task").on(t.taskId)],
);
