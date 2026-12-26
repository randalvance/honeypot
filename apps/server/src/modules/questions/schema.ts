import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { RequestOwner } from "../permissions/model.ts";
import type { ProjectId } from "../projects/model.ts";
import type { QuestionId, QuestionOption, QuestionState } from "./model.ts";

/** No foreign key to chats or runs, because a question and its answer stay after the chat is deleted. */
export const questions = sqliteTable(
	"questions",
	{
		id: text("id").$type<QuestionId>().primaryKey(),
		agentName: text("agent_name").notNull(),
		ownerKind: text("owner_kind").$type<RequestOwner["kind"]>().notNull(),
		ownerId: text("owner_id").notNull(),
		ownerLabel: text("owner_label").notNull(),
		projectId: text("project_id").$type<ProjectId>(),
		/** The `ask_owner` call's id in the agent's session. A call made again after a restart replaces it. */
		callId: text("call_id").notNull(),
		/** The call's input as the agent sent it, so a call made again after a restart is matched by value. */
		input: text("input", { mode: "json" })
			.$type<Record<string, unknown>>()
			.notNull(),
		text: text("text").notNull(),
		context: text("context"),
		options: text("options", { mode: "json" })
			.$type<readonly QuestionOption[]>()
			.notNull(),
		allowText: integer("allow_text", { mode: "boolean" }).notNull(),
		state: text("state", { mode: "json" }).$type<QuestionState>().notNull(),
		/** `state.kind`, so the waiting questions have an index. */
		stateKind: text("state_kind").$type<QuestionState["kind"]>().notNull(),
		createdAt: text("created_at").notNull(),
	},
	(t) => [
		index("questions_owner").on(t.ownerKind, t.ownerId),
		index("questions_waiting")
			.on(t.stateKind)
			.where(sql`state_kind = 'waiting'`),
	],
);
