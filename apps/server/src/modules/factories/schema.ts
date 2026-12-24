import { sql } from "drizzle-orm";
import {
	check,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { BoardId } from "../boards/model.ts";
import { boards } from "../boards/schema.ts";
import type { RunId } from "../runs/model.ts";
import { runs } from "../runs/schema.ts";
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
	},
	(t) => [uniqueIndex("factories_board").on(t.boardId)],
);

/** One row at most. Without it the limit across every factory is the default. */
export const factorySettings = sqliteTable(
	"factory_settings",
	{
		id: integer("id").primaryKey(),
		runLimit: integer("run_limit").notNull(),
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
