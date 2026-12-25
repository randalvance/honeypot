import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import type { AgentId } from "../agents/model.ts";
import type { TaskId } from "../boards/model.ts";
import type { FactoryId } from "../factories/model.ts";
import type { ProjectId, RepoKey, RepoRef } from "../projects/model.ts";
import { projects } from "../projects/schema.ts";
import type { End, Outcome, StepId, WorkflowId } from "../workflows/model.ts";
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
		/** The workflow a factory run follows. A run started by hand, or a factory run from before workflows, has none and is one agent's work. */
		workflowId: text("workflow_id").$type<WorkflowId>(),
		/** The blocked run whose work this run carries on, for a run that a person's retry started. No foreign key, because adding one rebuilds the table. */
		resumedFrom: text("resumed_from").$type<RunId>(),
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
		/** The step visit the part belongs to, for a run that follows a workflow. */
		visit: integer("visit"),
	},
	(t) => [index("run_parts_run").on(t.runId)],
);

/**
 * One visit of one step in a run that follows a workflow. A step's agent reports `outcome` and `note` while it works,
 * and the visit becomes a handoff once `handoff_to`, `head`, and `ended_at` are set, together, in the commit that also starts
 * the next visit or ends the run. The key makes a second handoff from one visit impossible.
 */
export const runSteps = sqliteTable(
	"run_steps",
	{
		runId: text("run_id")
			.$type<RunId>()
			.notNull()
			.references(() => runs.id),
		visit: integer("visit").notNull(),
		stepId: text("step_id").$type<StepId>().notNull(),
		agentId: text("agent_id").$type<AgentId>().notNull(),
		agentName: text("agent_name").notNull(),
		/** The commit the visit starts from. Unset on a run's first visit when the run starts from the default branch. */
		base: text("base"),
		startedAt: text("started_at").notNull(),
		outcome: text("outcome").$type<Outcome>(),
		note: text("note"),
		to: text("handoff_to").$type<StepId | End>(),
		head: text("head"),
		endedAt: text("ended_at"),
	},
	(t) => [
		primaryKey({ columns: [t.runId, t.visit] }),
		check(
			"run_step_handoff_columns",
			sql`(handoff_to is null and head is null and ended_at is null)
			or (handoff_to is not null and head is not null and ended_at is not null and outcome is not null and note is not null)`,
		),
		check("run_step_report_columns", sql`(outcome is null) = (note is null)`),
	],
);
