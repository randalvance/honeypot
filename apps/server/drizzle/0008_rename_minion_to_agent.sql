-- drizzle-kit generated this file, and its table rebuilds were replaced by hand.
-- They read `agent_id` from tables that still had `minion_id`, and dropping `chats` deletes every chat message
-- through the cascade, because `PRAGMA foreign_keys=OFF` does nothing inside the migration's transaction.
ALTER TABLE `minions` RENAME TO `agents`;--> statement-breakpoint
DROP INDEX `minions_name`;--> statement-breakpoint
CREATE UNIQUE INDEX `agents_name` ON `agents` (lower("name"));--> statement-breakpoint
ALTER TABLE `memory_notes` RENAME COLUMN "minion_id" TO "agent_id";--> statement-breakpoint
ALTER TABLE `runs` RENAME COLUMN "minion_id" TO "agent_id";--> statement-breakpoint
ALTER TABLE `runs` RENAME COLUMN "minion_name" TO "agent_name";--> statement-breakpoint
CREATE TABLE `__new_chats` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`agent_kind` text NOT NULL,
	`agent_id` text,
	`agent_name` text,
	`project_id` text,
	`repo_kind` text,
	`repo_key` text,
	`repo_default_branch` text,
	`claude_session_id` text,
	`status` text NOT NULL,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "chat_agent_columns" CHECK((agent_kind = 'companion' and agent_id is null and agent_name is null)
			or (agent_kind = 'agent' and agent_id is not null and agent_name is not null)),
	CONSTRAINT "chat_repo_columns" CHECK((repo_kind is null and repo_key is null and repo_default_branch is null)
			or (repo_kind is not null and repo_key is not null and repo_default_branch is not null))
);
--> statement-breakpoint
INSERT INTO `__new_chats`("id", "title", "agent_kind", "agent_id", "agent_name", "project_id", "repo_kind", "repo_key", "repo_default_branch", "claude_session_id", "status", "error", "created_at", "updated_at") SELECT "id", "title", CASE "agent_kind" WHEN 'minion' THEN 'agent' ELSE "agent_kind" END, "minion_id", "minion_name", "project_id", "repo_kind", "repo_key", "repo_default_branch", "claude_session_id", "status", "error", "created_at", "updated_at" FROM `chats`;--> statement-breakpoint
CREATE TABLE `__kept_chat_messages` AS SELECT rowid AS "kept_rowid", * FROM `chat_messages`;--> statement-breakpoint
DROP TABLE `chats`;--> statement-breakpoint
ALTER TABLE `__new_chats` RENAME TO `chats`;--> statement-breakpoint
INSERT INTO `chat_messages`(rowid, "id", "chat_id", "role", "parts", "status", "created_at") SELECT "kept_rowid", "id", "chat_id", "role", "parts", "status", "created_at" FROM `__kept_chat_messages`;--> statement-breakpoint
DROP TABLE `__kept_chat_messages`;--> statement-breakpoint
CREATE INDEX `chats_running` ON `chats` (`status`) WHERE status = 'running';--> statement-breakpoint
CREATE INDEX `chats_updated` ON `chats` (`updated_at`);--> statement-breakpoint
UPDATE `events` SET `type` = 'agent.changed', `data` = json_object('agentId', json_extract(`data`, '$.minionId')) WHERE `type` = 'minion.changed';
