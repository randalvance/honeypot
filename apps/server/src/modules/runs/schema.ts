import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import type { AgentId } from "../agents/model.ts";
import type { TaskId } from "../boards/model.ts";
import type { FactoryId } from "../factories/model.ts";
import type { ProjectId, RepoKey, RepoRef } from "../projects/model.ts";
import { projects } from "../projects/schema.ts";
import type { RunId, RunState, TranscriptPart } from "./model.ts";

/** No foreign key to agents, project repos, or factories, because one would stop the delete of one that a run used. A run keeps its own copy of the agent and the repo. */
export const runs = sqliteTable(
	"runs",
	{
		id: text("id").$type<RunId>().primaryKey(),
		projectId: text("project_id")
			.$type<ProjectId>()
			.notNull()
			.references(() => projects.id),
		repoKind: text("repo_kind").$type<RepoRef["kind"]>().notNull(),
		repoKey: text("repo_key").$type<RepoKey>().notNull(),
		repoDefaultBranch: text("repo_default_branch").notNull(),
		agentId: text("agent_id").$type<AgentId>().notNull(),
		agentName: text("agent_name").notNull(),
		brief: text("brief").notNull(),
		state: text("state")
			.$type<Exclude<RunState["kind"], "waiting">>()
			.notNull(),
		head: text("head"),
		reason: text("reason"),
		message: text("message"),
		startedAt: text("started_at").notNull(),
		endedAt: text("ended_at"),
		/** The agent's session, once the runtime reports one. A run that waited resumes it. */
		claudeSessionId: text("claude_session_id"),
		/**
		 * When the run stopped to wait for an answer to a permission request. The row's `state` stays `running`
		 * meanwhile: a new state would change the `run_state_columns` check, and SQLite rebuilds a table to do that,
		 * which deletes the run's parts through their foreign key.
		 */
		waitingSince: text("waiting_since"),
		/** Set together, for a run that a factory's pickup started for a task. No check says so, because adding one rebuilds the table, which deletes the run's parts. */
		taskId: text("task_id").$type<TaskId>(),
		factoryId: text("factory_id").$type<FactoryId>(),
	},
	(t) => [
		check(
			"run_state_columns",
			sql`(state = 'running' and ended_at is null and head is null and reason is null and message is null)
			or (state = 'succeeded' and ended_at is not null and head is not null and reason is null and message is null)
			or (state = 'failed' and ended_at is not null and head is null and reason is not null and message is not null)`,
		),
		check(
			"run_repo_kind_key",
			sql`(repo_kind = 'github' and substr(repo_key, 1, 1) <> '/') or (repo_kind = 'local' and substr(repo_key, 1, 1) = '/')`,
		),
		index("runs_running").on(t.state).where(sql`state = 'running'`),
		index("runs_task").on(t.taskId).where(sql`task_id is not null`),
	],
);

export const runParts = sqliteTable(
	"run_parts",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		runId: text("run_id")
			.$type<RunId>()
			.notNull()
			.references(() => runs.id, { onDelete: "cascade" }),
		part: text("part", { mode: "json" }).notNull().$type<TranscriptPart>(),
		at: text("at").notNull(),
	},
	(t) => [index("run_parts_run").on(t.runId)],
);
