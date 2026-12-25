import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Workflow, WorkflowId } from "./model.ts";

/** One row per workflow. `definition` is the whole workflow, checked against the workflow rules on every read. */
export const workflows = sqliteTable("workflows", {
	id: text("id").$type<WorkflowId>().primaryKey(),
	definition: text("definition", { mode: "json" }).notNull().$type<Workflow>(),
	createdAt: text("created_at").notNull(),
});
