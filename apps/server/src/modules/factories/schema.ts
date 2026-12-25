import { sql } from "drizzle-orm";
import {
	check,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { AgentId } from "../agents/model.ts";
import { agents } from "../agents/schema.ts";
import type { BoardId, TaskId } from "../boards/model.ts";
import { boards, tasks } from "../boards/schema.ts";
import type { RunId } from "../runs/model.ts";
import { runs } from "../runs/schema.ts";
import type { StepId } from "../workflows/model.ts";
import type { FactoryId } from "./model.ts";

/** Deleting the board deletes its factory. The runs it started keep its id. */
export const factories = sqliteTable(
	"factories",
	{
		id: text("id").$type<FactoryId>().primaryKey(),
		boardId: text("board_id")
			.$type<BoardId>()
			.notNull()
			.references(() => boards.id, { onDelete: "cascade" }),
		on: integer("on", { mode: "boolean" }).notNull(),
		runLimit: integer("run_limit").notNull(),
		createdAt: text("created_at").notNull(),
		/** How many times a review may send a run's work back before the task is blocked. */
		fixRounds: integer("fix_rounds").notNull().default(2),
	},
	(t) => [uniqueIndex("factories_board").on(t.boardId)],
);

/** The agent a factory names for a step that the factory staffs. A step with no row uses the task's assignee. Deleting the agent deletes its rows. */
export const factoryStepAgents = sqliteTable(
	"factory_step_agents",
	{
		factoryId: text("factory_id")
			.$type<FactoryId>()
			.notNull()
			.references(() => factories.id, { onDelete: "cascade" }),
		stepId: text("step_id").$type<StepId>().notNull(),
		agentId: text("agent_id")
			.$type<AgentId>()
			.notNull()
			.references(() => agents.id, { onDelete: "cascade" }),
	},
	(t) => [primaryKey({ columns: [t.factoryId, t.stepId] })],
);

/** One row at most. Without it the limit across every factory is the default. */
export const factorySettings = sqliteTable(
	"factory_settings",
	{
		id: integer("id").primaryKey(),
		runLimit: integer("run_limit").notNull(),
		/** Pause all: no factory starts a run while it is set. */
		paused: integer("paused", { mode: "boolean" }).notNull().default(false),
	},
	(t) => [check("factory_settings_one_row", sql`${t.id} = 1`)],
);

/** A person retried the task whose factory run this is. The task waits first in the queue until pickup starts it again. */
export const factoryRetries = sqliteTable("factory_retries", {
	runId: text("run_id")
		.$type<RunId>()
		.primaryKey()
		.references(() => runs.id),
	at: text("at").notNull(),
});

/**
 * Where a person put a queued task, or where Retry put it. A row counts only while the task's newest assignment is
 * the one in `assignedSeq`, the id of its `assigned` activity entry. `rank` shares one scale with that id, which
 * orders every task nobody moved, so the row needs no rank for any other task.
 */
export const factoryQueueRanks = sqliteTable(
	"factory_queue_ranks",
	{
		/** Two boards can show one task, so each factory keeps its own place for it. */
		factoryId: text("factory_id")
			.$type<FactoryId>()
			.notNull()
			.references(() => factories.id, { onDelete: "cascade" }),
		taskId: text("task_id")
			.$type<TaskId>()
			.notNull()
			.references(() => tasks.id),
		assignedSeq: integer("assigned_seq").notNull(),
		rank: real("rank").notNull(),
	},
	(t) => [primaryKey({ columns: [t.factoryId, t.taskId] })],
);

/** A person took the task out of its factory while this was its newest factory run. A failed run with a row no longer blocks the task, so assigning it again queues it. */
export const factoryTakeOuts = sqliteTable("factory_take_outs", {
	runId: text("run_id")
		.$type<RunId>()
		.primaryKey()
		.references(() => runs.id),
	at: text("at").notNull(),
});
