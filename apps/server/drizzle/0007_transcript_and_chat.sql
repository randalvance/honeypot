CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`chat_id` text NOT NULL,
	`role` text NOT NULL,
	`parts` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`chat_id`) REFERENCES `chats`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chat_messages_chat` ON `chat_messages` (`chat_id`);--> statement-breakpoint
CREATE TABLE `chats` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`agent_kind` text NOT NULL,
	`minion_id` text,
	`minion_name` text,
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
	CONSTRAINT "chat_agent_columns" CHECK((agent_kind = 'companion' and minion_id is null and minion_name is null)
			or (agent_kind = 'minion' and minion_id is not null and minion_name is not null)),
	CONSTRAINT "chat_repo_columns" CHECK((repo_kind is null and repo_key is null and repo_default_branch is null)
			or (repo_kind is not null and repo_key is not null and repo_default_branch is not null))
);
--> statement-breakpoint
CREATE INDEX `chats_running` ON `chats` (`status`) WHERE status = 'running';--> statement-breakpoint
CREATE INDEX `chats_updated` ON `chats` (`updated_at`);--> statement-breakpoint
CREATE TABLE `run_parts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` text NOT NULL,
	`part` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_parts_run` ON `run_parts` (`run_id`);