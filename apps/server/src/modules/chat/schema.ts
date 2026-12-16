import { sql } from "drizzle-orm";
import { check, index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { MinionId } from "../agents/model.ts";
import type { ProjectId, RepoKey, RepoRef } from "../projects/model.ts";
import { projects } from "../projects/schema.ts";
import type { TranscriptPart } from "../runs/model.ts";
import type {
	ChatAgent,
	ChatId,
	ChatMessageId,
	ChatMessageStatus,
	ChatStatus,
} from "./model.ts";

export const chats = sqliteTable(
	"chats",
	{
		id: text("id").$type<ChatId>().primaryKey(),
		title: text("title").notNull(),
		agentKind: text("agent_kind").$type<ChatAgent["kind"]>().notNull(),
		minionId: text("minion_id").$type<MinionId>(),
		minionName: text("minion_name"),
		projectId: text("project_id")
			.$type<ProjectId>()
			.references(() => projects.id, { onDelete: "set null" }),
		repoKind: text("repo_kind").$type<RepoRef["kind"]>(),
		repoKey: text("repo_key").$type<RepoKey>(),
		repoDefaultBranch: text("repo_default_branch"),
		claudeSessionId: text("claude_session_id"),
		status: text("status").$type<ChatStatus>().notNull(),
		error: text("error"),
		createdAt: text("created_at").notNull(),
		updatedAt: text("updated_at").notNull(),
	},
	(t) => [
		check(
			"chat_agent_columns",
			sql`(agent_kind = 'companion' and minion_id is null and minion_name is null)
			or (agent_kind = 'minion' and minion_id is not null and minion_name is not null)`,
		),
		check(
			"chat_repo_columns",
			sql`(repo_kind is null and repo_key is null and repo_default_branch is null)
			or (repo_kind is not null and repo_key is not null and repo_default_branch is not null)`,
		),
		index("chats_running").on(t.status).where(sql`status = 'running'`),
		index("chats_updated").on(t.updatedAt),
	],
);

export const chatMessages = sqliteTable(
	"chat_messages",
	{
		id: text("id").$type<ChatMessageId>().primaryKey(),
		chatId: text("chat_id")
			.$type<ChatId>()
			.notNull()
			.references(() => chats.id, { onDelete: "cascade" }),
		role: text("role").$type<"user" | "assistant">().notNull(),
		parts: text("parts", { mode: "json" }).notNull().$type<TranscriptPart[]>(),
		status: text("status").$type<ChatMessageStatus>().notNull(),
		createdAt: text("created_at").notNull(),
	},
	(t) => [index("chat_messages_chat").on(t.chatId)],
);
